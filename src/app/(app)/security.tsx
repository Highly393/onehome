import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Platform, Share } from 'react-native';

import { Button, Card, Divider, ListRow, Screen, SectionHeader, SwitchRow, Text, useToast } from '@/components/ui';
import { signOutEverywhere } from '@/features/auth/api';
import { deleteAccount, exportMyData } from '@/features/security/api';
import { useAppLock } from '@/features/security/app-lock';
import { useHousehold } from '@/features/household/household-provider';
import { can } from '@/features/household/permissions';
import { SafePhraseForm, useKeys } from '@/features/security/key-keeper';
import { fingerprint } from '@/lib/e2ee/crypto';
import { useTheme } from '@/theme/theme-provider';

export default function SecurityScreen() {
  const { spacing } = useTheme();
  const toast = useToast();
  const lock = useAppLock();
  const [busy, setBusy] = useState<'lock' | 'export' | 'delete' | null>(null);
  const keys = useKeys();
  const { current } = useHousehold();
  const [changingPhrase, setChangingPhrase] = useState(false);
  const [showPhrase, setShowPhrase] = useState(false);

  const toggleLock = async (on: boolean) => {
    setBusy('lock');
    try {
      const res = await lock.setEnabled(on);
      if (!res.ok && res.reason) toast.error(res.reason);
      else toast.success(on ? 'App lock is on' : 'App lock is off');
    } finally {
      setBusy(null);
    }
  };

  const download = async () => {
    setBusy('export');
    try {
      const json = await exportMyData();
      if (Platform.OS === 'web') {
        // Most browsers have no share sheet, so save the file instead.
        const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = 'my-onehome-data.json';
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 10_000);
      } else {
        await Share.share({ title: 'My OneHome data', message: json });
      }
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(null);
    }
  };

  const confirmDelete = () =>
    Alert.alert(
      'Delete your account?',
      'This permanently deletes your profile, private chats, messages and reminders. Households you own on your own are deleted too. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete account',
          style: 'destructive',
          onPress: async () => {
            setBusy('delete');
            try {
              await deleteAccount();
            } catch (e) {
              toast.error(e);
              setBusy(null);
            }
          },
        },
      ],
    );

  const familyKey = keys.activeHousehold ? keys.households.get(keys.activeHousehold) : undefined;
  const phrase = keys.activeHousehold ? keys.safePhrases.get(keys.activeHousehold) : undefined;
  const canSetPhrase = can.setSafePhrase(current?.role) && !!familyKey && !!keys.activeHousehold;

  if (changingPhrase && keys.activeHousehold) {
    return (
      <Screen>
        <SafePhraseForm
          householdId={keys.activeHousehold}
          firstTime={phrase === null}
          onDone={() => {
            setChangingPhrase(false);
            toast.success('Secret words saved');
          }}
          onCancel={() => setChangingPhrase(false)}
        />
      </Screen>
    );
  }

  return (
    <Screen>
      <SectionHeader title="End-to-end encryption" />
      <Card style={{ gap: 6 }}>
        <Text variant="bodyStrong">{familyKey ? 'On for this household' : keys.status === 'ready' ? 'Waiting for your family key' : 'Starting…'}</Text>
        <Text tone="textSecondary">
          Plans, tasks, lists, chats, photos, voice notes, notes, meal plans and locations are encrypted on your phone. Only your
          family’s phones hold the key, so nobody running OneHome can read them.
        </Text>
        {keys.me ? (
          <Text variant="caption" tone="textMuted" selectable>
            Your key fingerprint: {fingerprint(keys.me.publicKey)}
            {familyKey ? ` · family key version ${familyKey.current}` : ''}
          </Text>
        ) : null}
      </Card>
      <SectionHeader title="Family secret words" />
      <Card style={{ gap: 8 }}>
        <Text tone="textSecondary">
          A new phone or family member types these to open what was saved before. Without them they can still chat and add
          things, and older items open when a family member who has the key opens OneHome. If every phone is lost and nobody remembers the words, what was saved can’t be recovered.
        </Text>
        {phrase ? (
          <Text variant="bodyStrong" selectable testID="safe-phrase-value">
            {showPhrase ? `“${phrase}”` : '•••• •••• ••••'}
          </Text>
        ) : (
          <Text variant="bodyStrong">{phrase === null ? 'Not set' : 'Loading…'}</Text>
        )}
        {phrase ? (
          <Button
            label={showPhrase ? 'Hide' : 'Show'}
            variant="secondary"
            size="sm"
            icon={showPhrase ? 'eye-off-outline' : 'eye-outline'}
            onPress={() => setShowPhrase((v) => !v)}
          />
        ) : null}
        {canSetPhrase ? (
          <Button
            label={phrase ? 'Change secret words' : 'Set secret words'}
            variant="secondary"
            size="sm"
            onPress={() => setChangingPhrase(true)}
            testID="safe-phrase-change"
          />
        ) : null}
      </Card>

      {Platform.OS !== 'web' ? (
        <>
      <SectionHeader title="On this device" />
      <Card style={{ paddingVertical: spacing.xs }}>
        <SwitchRow
          title="App lock"
          subtitle="Require Face ID, fingerprint or your passcode to open OneHome"
          value={lock.enabled}
          onChange={(v) => {
            if (busy !== 'lock') toggleLock(v);
          }}
        />
      </Card>
        </>
      ) : null}
      <Card style={{ paddingVertical: spacing.xs }}>
        <ListRow
          icon="phone-portrait-outline"
          title="Sign out of all devices"
          subtitle="Use this if you lose a phone or shared your password"
          onPress={() =>
            Alert.alert('Sign out everywhere?', 'Every phone signed in to your account, including this one, will need to sign in again.', [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Sign out everywhere', style: 'destructive', onPress: () => signOutEverywhere().catch((e) => toast.error(e)) },
            ])
          }
        />
      </Card>
      <Text variant="caption" tone="textMuted">
        Your sign-in is stored in the phone’s secure keystore. OneHome hides its content in the app switcher, and signing out removes reminders from this device.
      </Text>

      <SectionHeader title="Your data" />
      <Card style={{ paddingVertical: spacing.xs }}>
        <ListRow icon="shield-checkmark-outline" title="Privacy policy" onPress={() => router.push('/privacy')} />
        <Divider />
        <ListRow icon="document-text-outline" title="Terms of use" onPress={() => router.push('/terms')} />
        <Divider />
        <ListRow icon="download-outline" title={busy === 'export' ? 'Preparing…' : 'Download my data'} subtitle="Everything OneHome stores about you" onPress={download} />
        <Divider />
        <ListRow icon="trash-outline" title={busy === 'delete' ? 'Deleting…' : 'Delete account'} destructive onPress={confirmDelete} />
      </Card>
    </Screen>
  );
}
