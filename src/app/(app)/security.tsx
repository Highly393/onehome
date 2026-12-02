import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Share } from 'react-native';

import { Card, Divider, ListRow, Screen, SectionHeader, SwitchRow, Text, useToast } from '@/components/ui';
import { signOutEverywhere } from '@/features/auth/api';
import { deleteAccount, exportMyData } from '@/features/security/api';
import { useAppLock } from '@/features/security/app-lock';
import { RecoveryCodeScreen, useKeys } from '@/features/security/key-keeper';
import { fingerprint } from '@/lib/e2ee/crypto';
import { newRecoveryKey } from '@/lib/e2ee/keeper';
import { useTheme } from '@/theme/theme-provider';

export default function SecurityScreen() {
  const { spacing } = useTheme();
  const toast = useToast();
  const lock = useAppLock();
  const [busy, setBusy] = useState<'lock' | 'export' | 'delete' | 'recovery' | null>(null);
  const keys = useKeys();
  const [newCode, setNewCode] = useState<string | null>(null);

  const replaceRecoveryKey = () =>
    Alert.alert('Make a new recovery key?', 'Your old recovery key will stop working. Save the new one somewhere safe.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Make new key',
        onPress: async () => {
          if (!keys.userId) return;
          setBusy('recovery');
          try {
            setNewCode(await newRecoveryKey(keys.userId));
          } catch (e) {
            toast.error(e);
          } finally {
            setBusy(null);
          }
        },
      },
    ]);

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
      await Share.share({ title: 'My OneHome data', message: json });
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

  if (newCode) return <RecoveryCodeScreen code={newCode} onDone={() => setNewCode(null)} />;

  const familyKey = keys.activeHousehold ? keys.households.get(keys.activeHousehold) : undefined;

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
      <Card style={{ paddingVertical: spacing.xs }}>
        <ListRow
          icon="key-outline"
          title={busy === 'recovery' ? 'Making a new key…' : 'New recovery key'}
          subtitle="Lost the one you saved? Make a new one while you have this phone"
          onPress={replaceRecoveryKey}
        />
      </Card>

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
        <ListRow icon="download-outline" title={busy === 'export' ? 'Preparing…' : 'Download my data'} subtitle="Everything OneHome stores about you" onPress={download} />
        <Divider />
        <ListRow icon="trash-outline" title={busy === 'delete' ? 'Deleting…' : 'Delete account'} destructive onPress={confirmDelete} />
      </Card>
    </Screen>
  );
}
