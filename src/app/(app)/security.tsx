import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Platform, Share } from 'react-native';

import { Card, Divider, ListRow, Screen, SectionHeader, SwitchRow, Text, useToast } from '@/components/ui';
import { signOutEverywhere } from '@/features/auth/api';
import { deleteAccount, exportMyData } from '@/features/security/api';
import { useAppLock } from '@/features/security/app-lock';
import { useTheme } from '@/theme/theme-provider';

export default function SecurityScreen() {
  const { spacing } = useTheme();
  const toast = useToast();
  const lock = useAppLock();
  const [busy, setBusy] = useState<'lock' | 'export' | 'delete' | null>(null);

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

  return (
    <Screen>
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
