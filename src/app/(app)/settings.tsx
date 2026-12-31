import Constants from 'expo-constants';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Alert, Platform, Pressable, View } from 'react-native';

import { HeroButton, TabScreen } from '@/components/tab-screen';
import { Avatar, Card, Divider, Icon, ListRow, Text, useToast } from '@/components/ui';
import { signOut } from '@/features/auth/api';
import { useAuth } from '@/features/auth/auth-provider';
import { useCurrentHousehold, useHousehold } from '@/features/household/household-provider';
import { roleLabels } from '@/features/household/permissions';
import { useTheme } from '@/theme/theme-provider';
import { pastel, pastelInk, tileColors } from '@/theme/tokens';

const INSET = 42;
/** Phone-only features (push, biometrics) are left out of the web app. */
const NATIVE = Platform.OS !== 'web';

/** Your profile, your households and your account. Opened from the side menu. */
export default function SettingsScreen() {
  const { colors } = useTheme();
  const toast = useToast();
  const { profile, session } = useAuth();
  const household = useCurrentHousehold();
  const { households, select } = useHousehold();

  const confirmSignOut = () =>
    Alert.alert('Sign out?', 'You can sign back in at any time.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: () => signOut().catch((e) => toast.error(e)) },
    ]);

  return (
    <TabScreen
      sock="settings"
      tabBar={false}
      hero={{
        word: 'Settings',
        color: pastel.pink,
        icon: 'settings',
        sub: household.name,
        left: router.canGoBack() ? <HeroButton icon="chevron-back" label="Go back" onPress={() => router.back()} color={pastelInk.pink} /> : undefined,
      }}>
      <Card onPress={() => router.push('/profile')} accessibilityLabel="Your profile" style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <Avatar name={profile?.display_name} color={profile?.avatar_color} size={58} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="title" style={{ fontSize: 20 }}>{profile?.display_name}</Text>
          <Text variant="caption" tone="textSecondary" numberOfLines={1}>
            {session?.user.email} · {roleLabels[household.role]}
          </Text>
        </View>
        <Icon name="chevron-forward" size={16} color={colors.textMuted} />
      </Card>

      <GroupLabel>Household</GroupLabel>
      <Card style={{ paddingVertical: 0 }}>
        <ListRow icon="home" tile={tileColors.hearth} title={household.name} subtitle="Settings, members & invitations" onPress={() => router.push('/household/settings')} />
        <Divider inset={INSET} />
        <ListRow icon="people" tile={tileColors.blue} title="Members" subtitle={`${household.members.length} ${household.members.length === 1 ? 'person' : 'people'}`} onPress={() => router.push('/household/members')} />
        {households.length > 1
          ? households
              .filter((h) => h.id !== household.id)
              .map((h) => (
                <View key={h.id}>
                  <Divider inset={INSET} />
                  <ListRow icon="swap-horizontal" tile={tileColors.teal} title={`Switch to ${h.name}`} subtitle={roleLabels[h.role]} onPress={() => select(h.id)} />
                </View>
              ))
          : null}
        <Divider inset={INSET} />
        <ListRow icon="key" tile={tileColors.grey} title="Join another household" onPress={() => router.push('/join')} />
        <Divider inset={INSET} />
        <ListRow icon="add" tile={tileColors.green} title="Create another household" onPress={() => router.push('/household/new')} />
      </Card>

      <GroupLabel>Account</GroupLabel>
      <Card style={{ paddingVertical: 0 }}>
        <ListRow icon="color-palette" tile={tileColors.indigo} title="Appearance" subtitle="Sky colours, dark mode and weather effects" onPress={() => router.push('/appearance')} />
        <Divider inset={INSET} />
        {NATIVE ? (
          <>
            <ListRow icon="options" tile={tileColors.red} title="Notification preferences" onPress={() => router.push('/preferences')} />
            <Divider inset={INSET} />
          </>
        ) : null}
        <ListRow icon="lock-closed" tile={tileColors.blue} title="Security & privacy" subtitle="App lock, your data, delete account" onPress={() => router.push('/security')} />
        <Divider inset={INSET} />
        <ListRow icon="log-out-outline" title="Sign out" destructive onPress={confirmSignOut} />
      </Card>
      <Footer />
    </TabScreen>
  );
}

function GroupLabel({ children }: { children: string }) {
  return (
    <Text variant="overline" tone="textSecondary" style={{ marginBottom: -8, marginTop: 6, paddingHorizontal: 4 }}>
      {children}
    </Text>
  );
}

/** A small sign-off at the bottom, with the build so support questions are easy. */
function Footer() {
  const version = Constants.expoConfig?.version ?? '';
  return (
    <View style={{ alignItems: 'center', gap: 4, paddingTop: 8 }}>
      {/* The family from the "Mom?" film. */}
      <Image source={require('@/../assets/images/pixel/family.png')} style={{ width: 196, height: 112 }} contentFit="contain" accessibilityLabel="A pixel art family" />
      <Text variant="caption" tone="textMuted" align="center">
        Made for families, private by design.
      </Text>
      {/* Hold the version number for the end credits. */}
      <Pressable onLongPress={() => router.push('/credits')} delayLongPress={600} hitSlop={10} accessibilityLabel={`OneHome version ${version}`}>
        <Text variant="caption" tone="textMuted" align="center" style={{ fontSize: 11, fontVariant: ['tabular-nums'] }}>
          OneHome {version}
        </Text>
      </Pressable>
    </View>
  );
}
