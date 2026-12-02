import { useQueryClient } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import * as Crypto from 'expo-crypto';
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { ActivityIndicator, AppState, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BrandMark } from '@/components/brand';
import { Button, Card, Icon, Text, TextField } from '@/components/ui';
import { setRandomSource } from '@/lib/e2ee/crypto';
import { dismissRecoveryCode, loadIdentity, restoreWithCode, shareWithMissing, startFresh, syncHousehold } from '@/lib/e2ee/keeper';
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
 * Shows the recovery screens when needed; otherwise renders the app.
 */
export function KeyKeeper({ userId, householdId, children }: { userId: string; householdId: string | null; children: ReactNode }) {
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
  if (keys.newRecoveryCode) return <RecoveryCodeScreen code={keys.newRecoveryCode} onDone={dismissRecoveryCode} />;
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

/** Shown once when a key pair is made (and on demand from Security). */
export function RecoveryCodeScreen({ code, onDone }: { code: string; onDone: () => void }) {
  const { colors } = useTheme();
  const [copied, setCopied] = useState(false);
  return (
    <FullScreen>
      <View style={{ alignItems: 'center', gap: 10 }}>
        <Icon name="key-outline" size={44} color={colors.primary} />
        <Text variant="title" align="center">Save your recovery key</Text>
        <Text tone="textSecondary" align="center">
          Your family’s plans, lists, chats and notes are now end-to-end encrypted. Only your family’s phones can read them, not even
          the people who run OneHome.
        </Text>
      </View>
      <Card style={{ alignItems: 'center', gap: 12, paddingVertical: 22 }}>
        <Text variant="title" selectable testID="recovery-code" style={{ letterSpacing: 1, fontSize: 20, textAlign: 'center' }}>
          {code}
        </Text>
        <Button
          label={copied ? 'Copied' : 'Copy'}
          variant="secondary"
          size="sm"
          icon={copied ? 'checkmark' : 'copy-outline'}
          onPress={async () => {
            await Clipboard.setStringAsync(code);
            setCopied(true);
          }}
        />
      </Card>
      <Card style={{ gap: 8 }}>
        <Text variant="bodyStrong">Why it matters</Text>
        <Text tone="textSecondary">
          If you get a new phone or reinstall the app, this key unlocks your data. Keep it somewhere safe, like a password manager or
          written down at home. Nobody can reset it for you.
        </Text>
        <Text tone="textSecondary">If you lose it, a family member’s phone can still let you back in, but anything only you could read (your food profile) can’t be recovered.</Text>
      </Card>
      <Button label="I’ve saved it" onPress={onDone} testID="recovery-saved" />
    </FullScreen>
  );
}

function UnlockScreen({ userId }: { userId: string }) {
  const { colors } = useTheme();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<'code' | 'fresh' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmFresh, setConfirmFresh] = useState(false);

  const unlock = async () => {
    setBusy('code');
    setError(null);
    try {
      await restoreWithCode(userId, code);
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

  return (
    <FullScreen>
      <View style={{ alignItems: 'center', gap: 10 }}>
        <BrandMark size={56} />
        <Text variant="title" align="center">Unlock on this phone</Text>
        <Text tone="textSecondary" align="center">
          Your family’s data is end-to-end encrypted. Enter the recovery key you saved to read it on this phone.
        </Text>
      </View>
      <TextField
        label="Recovery key"
        value={code}
        onChangeText={setCode}
        placeholder="XXXX-XXXX-XXXX-XXXX-XXXX"
        autoCapitalize="characters"
        autoCorrect={false}
        testID="recovery-input"
      />
      {error ? <Text tone="danger">{error}</Text> : null}
      <Button label="Unlock" onPress={unlock} loading={busy === 'code'} disabled={code.replace(/[^A-Za-z0-9]/g, '').length < 20 || !!busy} />
      <Card style={{ gap: 8, marginTop: 12 }}>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <Icon name="help-circle-outline" size={20} color={colors.textSecondary} />
          <Text variant="bodyStrong">Lost your recovery key?</Text>
        </View>
        <Text tone="textSecondary">
          Start fresh with a new key. Your family’s shared data comes back as soon as a family member opens OneHome. Your own food
          profile can’t be recovered.
        </Text>
        {confirmFresh ? (
          <Button label="Yes, start fresh" variant="danger" onPress={fresh} loading={busy === 'fresh'} disabled={!!busy} />
        ) : (
          <Button label="Start fresh" variant="secondary" onPress={() => setConfirmFresh(true)} disabled={!!busy} />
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

/** Small banner while a new member waits for the family key. */
export function KeyWaitingBanner() {
  const keys = useKeys();
  const { colors } = useTheme();
  if (!keys.activeHousehold || !keys.waiting.has(keys.activeHousehold)) return null;
  return (
    <Card style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
      {keys.status === 'loading' ? <ActivityIndicator /> : <Icon name="lock-closed-outline" size={20} color={colors.primary} />}
      <Text tone="textSecondary" style={{ flex: 1 }}>
        Your family’s data is encrypted. It unlocks on this phone as soon as a family member opens OneHome.
      </Text>
    </Card>
  );
}
