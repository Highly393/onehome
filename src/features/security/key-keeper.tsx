import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Crypto from 'expo-crypto';
import { router } from 'expo-router';
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { ActivityIndicator, AppState, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BrandMark } from '@/components/brand';
import { Button, Card, Icon, Text, TextField } from '@/components/ui';
import { useHousehold } from '@/features/household/household-provider';
import { can } from '@/features/household/permissions';
import { safePhraseProblem, SAFE_PHRASE_MIN_WORDS, setRandomSource } from '@/lib/e2ee/crypto';
import {
  joinWithPhrase,
  loadIdentity,
  myBackupKind,
  restoreWithCode,
  restoreWithPhrase,
  setSafePhrase,
  shareWithMissing,
  startFresh,
  startNewFamilyKey,
  syncHousehold,
  syncSafePhrase,
} from '@/lib/e2ee/keeper';
import { getKeyState, resetKeys, subscribeKeys, updateKeys } from '@/lib/e2ee/keyring';
import { lockExistingContent } from '@/lib/e2ee/lock-existing';
import { toUserMessage as errorMessage } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import { useTheme } from '@/theme/theme-provider';

setRandomSource((n) => Crypto.getRandomBytes(n));

/** Re-renders when keys change. */
export function useKeys() {
  // The state object is replaced on every change, so it is its own snapshot.
  return useSyncExternalStore(subscribeKeys, getKeyState, getKeyState);
}

const SYNC_EVERY_MS = 5 * 60_000;

/**
 * Loads this phone's keys, keeps the family key in sync (sharing it with new
 * members, rotating it after someone leaves) and locks older readable data.
 * The family picks secret words (Home asks a grown-up; they can be changed
 * under Security), and typing them opens everything on a new phone.
 */
export function KeyKeeper({
  userId,
  householdId,
  children,
}: {
  userId: string;
  householdId: string | null;
  children: ReactNode;
}) {
  const qc = useQueryClient();
  const keys = useKeys();
  const locked = useRef(new Set<string>());

  // Identity
  useEffect(() => {
    let cancelled = false;
    loadIdentity(userId).catch((e) => {
      if (!cancelled) updateKeys({ status: 'error', error: errorMessage(e) });
    });
    return () => {
      cancelled = true;
      resetKeys();
    };
  }, [userId]);

  // Family key for the open household
  const ready = keys.status === 'ready';
  useEffect(() => {
    updateKeys({ activeHousehold: householdId });
    if (!ready || !householdId) return;
    let cancelled = false;
    const sync = async () => {
      try {
        const before = getKeyState().households.get(householdId)?.current;
        await syncHousehold(householdId);
        if (cancelled) return;
        askForKey();
        if (getKeyState().households.get(householdId)?.current !== before) qc.invalidateQueries();
        if (getKeyState().households.has(householdId) && !locked.current.has(householdId)) {
          locked.current.add(householdId);
          const n = await lockExistingContent(householdId);
          if (n > 0) qc.invalidateQueries();
        }
      } catch (e) {
        console.warn('[e2ee] sync failed', errorMessage(e));
      }
    };
    // Phones still waiting for the family key ask on a broadcast channel;
    // any phone holding it answers by sharing. Messages carry no data.
    const ask = supabase.channel(`e2ee:${householdId}`, { config: { broadcast: { self: false } } });
    const askForKey = () => {
      if (getKeyState().waiting.has(householdId)) ask.send({ type: 'broadcast', event: 'need-key', payload: {} }).catch(() => undefined);
    };
    ask
      .on('broadcast', { event: 'need-key' }, () => {
        if (getKeyState().households.has(householdId)) shareWithMissing(householdId).catch(() => undefined);
      })
      .subscribe((status) => status === 'SUBSCRIBED' && askForKey());
    const waitTimer = setInterval(askForKey, 30_000);

    const channel = supabase
      .channel(`keys:${householdId}:${userId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'household_keys', filter: `user_id=eq.${userId}` }, sync)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'household_members', filter: `household_id=eq.${householdId}` }, () => {
        // Someone joined (share the key) or left (rotate it).
        sync();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'household_safe_phrases', filter: `household_id=eq.${householdId}` }, () => {
        // The family changed its safe phrase: re-lock our backup with it.
        syncSafePhrase(householdId).catch((e) => console.warn('[e2ee] safe phrase sync failed', errorMessage(e)));
      })
      .subscribe();
    sync();
    const appState = AppState.addEventListener('change', (s) => s === 'active' && sync());
    const timer = setInterval(() => shareWithMissing(householdId).catch(() => undefined), SYNC_EVERY_MS);
    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
      supabase.removeChannel(ask);
      appState.remove();
      clearInterval(timer);
      clearInterval(waitTimer);
    };
  }, [ready, householdId, userId, qc]);

  if (keys.status === 'needs-restore') return <UnlockScreen userId={userId} />;
  if (keys.status === 'error') return <KeyErrorScreen message={keys.error} userId={userId} />;
  return <>{children}</>;
}

function FullScreen({ children }: { children: ReactNode }) {
  const { colors, spacing } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={{ padding: spacing.lg, paddingTop: insets.top + spacing.xl, paddingBottom: insets.bottom + spacing.xl, gap: spacing.md }}
      keyboardShouldPersistTaps="handled">
      {children}
    </ScrollView>
  );
}

/**
 * Pick or change the optional family safe phrase, from Security.
 */
export function SafePhraseForm({
  householdId,
  firstTime = false,
  onDone,
  onCancel,
}: {
  householdId: string;
  firstTime?: boolean;
  onDone: () => void;
  onCancel: () => void;
}) {
  const { colors } = useTheme();
  const [phrase, setPhrase] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const problem = phrase.trim() ? safePhraseProblem(phrase) : null;
  const mismatch = again.trim() !== '' && again.trim().toLowerCase().replace(/\s+/g, ' ') !== phrase.trim().toLowerCase().replace(/\s+/g, ' ');

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await setSafePhrase(householdId, phrase);
      onDone();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <View style={{ alignItems: 'center', gap: 10 }}>
        <Icon name="chatbubble-ellipses-outline" size={44} color={colors.primary} />
        <Text variant="title" align="center">{firstTime ? 'Pick your family’s secret words' : 'Change your family’s secret words'}</Text>
        <Text tone="textSecondary" align="center">
          {firstTime
            ? 'Your family’s plans, lists, chats and notes are end-to-end encrypted. Secret words are how anyone in the family unlocks them on a new phone.'
            : 'Everyone in the family will use the new words on a new phone. The old ones stop working.'}
        </Text>
      </View>
      <Card style={{ gap: 8 }}>
        <Text variant="bodyStrong">Make it easy to remember, hard to guess</Text>
        <Text tone="textSecondary">
          Use {SAFE_PHRASE_MIN_WORDS} or more words only your family would think of, like “purple tiger eats toast”. Capitals and spaces don’t matter.
          Avoid names, birthdays or anything on social media.
        </Text>
      </Card>
      <TextField
        label="Secret words"
        value={phrase}
        onChangeText={setPhrase}
        placeholder="purple tiger eats toast"
        autoCapitalize="none"
        autoCorrect={false}
        error={problem ?? undefined}
        testID="safe-phrase-input"
      />
      <TextField
        label="Type them again"
        value={again}
        onChangeText={setAgain}
        autoCapitalize="none"
        autoCorrect={false}
        error={mismatch ? 'The two don’t match.' : undefined}
        testID="safe-phrase-again"
      />
      {error ? <Text tone="danger">{error}</Text> : null}
      <Button
        label={busy ? 'Locking your keys…' : 'Save secret words'}
        onPress={save}
        loading={busy}
        disabled={!phrase.trim() || !!problem || !again.trim() || mismatch || busy}
        testID="safe-phrase-save"
      />
      <Text variant="caption" tone="textMuted" align="center">
        Tell your family in person. Everyone in this household can see them under Security, and nobody at OneHome can.
      </Text>
      <Button label={firstTime ? 'Not now' : 'Cancel'} variant="secondary" onPress={onCancel} disabled={busy} />
    </>
  );
}

function UnlockScreen({ userId }: { userId: string }) {
  const { colors } = useTheme();
  const [kind, setKind] = useState<'safe-phrase' | 'recovery-key' | 'none' | null>(null);
  const [secret, setSecret] = useState('');
  const [busy, setBusy] = useState<'unlock' | 'fresh' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmFresh, setConfirmFresh] = useState(false);

  useEffect(() => {
    myBackupKind()
      .then(async (k) => {
        // No phrase saved: nothing to type, so carry straight on with a new key.
        // The family's shared data comes back as soon as a family member opens OneHome.
        if (k === 'none') await startFresh(userId);
        else setKind(k);
      })
      .catch((e) => {
        setKind('none');
        setError(errorMessage(e));
      });
  }, [userId]);

  const unlock = async () => {
    setBusy('unlock');
    setError(null);
    try {
      if (kind === 'recovery-key') await restoreWithCode(userId, secret);
      else await restoreWithPhrase(userId, secret);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };
  const fresh = async () => {
    setBusy('fresh');
    setError(null);
    try {
      await startFresh(userId);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const isCode = kind === 'recovery-key';
  const ready = isCode ? secret.replace(/[^A-Za-z0-9]/g, '').length >= 20 : secret.trim().length > 0;

  return (
    <FullScreen>
      <View style={{ alignItems: 'center', gap: 10 }}>
        <BrandMark size={56} />
        <Text variant="title" align="center">Unlock on this phone</Text>
        <Text tone="textSecondary" align="center">
          {kind === 'none'
            ? 'Your family’s data is end-to-end encrypted. Couldn’t get it ready on this phone.'
            : isCode
              ? 'Your family’s data is end-to-end encrypted. Enter the recovery key you saved to read it on this phone.'
              : 'Your family’s data is end-to-end encrypted. Enter your family’s secret words to read it on this phone.'}
        </Text>
      </View>
      {kind === null ? <ActivityIndicator /> : null}
      {kind && kind !== 'none' ? (
        <>
          <TextField
            label={isCode ? 'Recovery key' : 'Family secret words'}
            value={secret}
            onChangeText={setSecret}
            placeholder={isCode ? 'XXXX-XXXX-XXXX-XXXX-XXXX' : 'purple tiger eats toast'}
            autoCapitalize={isCode ? 'characters' : 'none'}
            autoCorrect={false}
            secure={!isCode}
            testID="unlock-input"
          />
          {error ? <Text tone="danger">{error}</Text> : null}
          <Button
            label={busy === 'unlock' ? 'Unlocking…' : 'Unlock'}
            onPress={unlock}
            loading={busy === 'unlock'}
            disabled={!ready || !!busy}
            testID="unlock-button"
          />
        </>
      ) : null}
      {kind === 'none' && error ? <Text tone="danger">{error}</Text> : null}
      <Card style={{ gap: 8, marginTop: 12 }}>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <Icon name="help-circle-outline" size={20} color={colors.textSecondary} />
          <Text variant="bodyStrong">{kind === 'none' ? 'Get back in' : isCode ? 'Lost your recovery key?' : 'Don’t know the secret words?'}</Text>
        </View>
        <Text tone="textSecondary">
          {isCode || kind === 'none'
            ? 'Continue without it.'
            : 'Ask a grown-up in your family: they can see them in OneHome under Security. Or continue without it.'}{' '}
          Your family’s shared data comes back as soon as a family member opens OneHome. Your own food profile can’t be recovered.
        </Text>
        {confirmFresh ? (
          <Button label="Yes, continue without it" variant="danger" onPress={fresh} loading={busy === 'fresh'} disabled={!!busy} />
        ) : (
          <Button label="Continue without it" variant="secondary" onPress={() => setConfirmFresh(true)} disabled={!!busy} />
        )}
      </Card>
    </FullScreen>
  );
}

function KeyErrorScreen({ message, userId }: { message: string | null; userId: string }) {
  const [busy, setBusy] = useState(false);
  return (
    <FullScreen>
      <View style={{ alignItems: 'center', gap: 10, paddingTop: 40 }}>
        <BrandMark size={56} />
        <Text variant="title" align="center">Couldn’t load your encryption keys</Text>
        <Text tone="textSecondary" align="center">{message ?? 'Check your connection and try again.'}</Text>
      </View>
      <Button
        label="Try again"
        loading={busy}
        onPress={async () => {
          setBusy(true);
          try {
            await loadIdentity(userId);
          } catch (e) {
            updateKeys({ status: 'error', error: errorMessage(e) });
          } finally {
            setBusy(false);
          }
        }}
      />
    </FullScreen>
  );
}

/**
 * Shown while this phone doesn't have the family key (type the secret words to
 * get in), and to a grown-up whose family hasn't picked any words yet.
 */
export function KeyWaitingBanner() {
  const keys = useKeys();
  const qc = useQueryClient();
  const { colors } = useTheme();
  const role = useHousehold().current?.role;
  const [words, setWords] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmNew, setConfirmNew] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const householdId = keys.activeHousehold;
  const waiting = !!householdId && keys.waiting.has(householdId);
  const grownUp = can.setSafePhrase(role);

  const hasWords = useQuery({
    queryKey: ['key-lock', householdId],
    enabled: waiting,
    queryFn: async () => {
      const { data, error: e } = await supabase.from('household_key_locks').select('version').eq('household_id', householdId!).maybeSingle();
      if (e) throw e;
      return !!data;
    },
  });

  if (!householdId) return null;

  if (!waiting) {
    if (!grownUp || !keys.households.has(householdId) || keys.safePhrases.get(householdId) !== null) return null;
    return (
      <Card style={{ gap: 10 }}>
        <Text tone="textSecondary">Pick your family’s secret words. They are how a new phone or family member gets in.</Text>
        <Button label="Set secret words" size="sm" onPress={() => router.push('/security')} testID="set-words" />
      </Card>
    );
  }

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
      await qc.invalidateQueries();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const noWords = hasWords.data === false;

  return (
    <Card style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
        <Icon name="lock-closed-outline" size={20} color={colors.primary} />
        <Text tone="textSecondary" style={{ flex: 1 }}>
          {noWords
            ? 'Your family’s data is encrypted. It opens here when a family member who has the key opens OneHome.'
            : 'Your family’s data is encrypted. Type your family’s secret words to open it on this phone.'}
        </Text>
      </View>
      {noWords ? null : (
        <>
          <TextField label="Secret words" value={words} onChangeText={setWords} autoCapitalize="none" autoCorrect={false} secure testID="join-words" />
          <Button label="Unlock" onPress={() => run(() => joinWithPhrase(householdId, words))} loading={busy} disabled={!words.trim() || busy} testID="join-unlock" />
        </>
      )}
      {error ? <Text tone="danger">{error}</Text> : null}
      {noWords && grownUp ? (
        confirmNew ? (
          <Button label="Yes, older locked items stay locked" variant="danger" size="sm" onPress={() => run(() => startNewFamilyKey(householdId))} loading={busy} />
        ) : (
          <Button label="No phone has the key? Start a new one" variant="secondary" size="sm" onPress={() => setConfirmNew(true)} />
        )
      ) : null}
    </Card>
  );
}
