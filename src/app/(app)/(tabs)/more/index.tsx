import Constants from 'expo-constants';
import { router } from 'expo-router';
import { Alert, Platform, Pressable, View } from 'react-native';

import { TabScreen } from '@/components/tab-screen';
import { Avatar, Card, Divider, Icon, ListRow, Text } from '@/components/ui';
import { signOut } from '@/features/auth/api';
import { useAuth, useUserId } from '@/features/auth/auth-provider';
import { useConversations } from '@/features/chat/api';
import { useDashboardCounts } from '@/features/home/api';
import { useCurrentHousehold, useHousehold } from '@/features/household/household-provider';
import { can, roleLabels } from '@/features/household/permissions';
import { useTheme } from '@/theme/theme-provider';
import { pastel, tileColors } from '@/theme/tokens';

const INSET = 42;
/** Phone-only features (push, camera, biometrics) are left out of the web app. */
const NATIVE = Platform.OS !== 'web';

export default function MoreScreen() {
  const { colors } = useTheme();
  const { profile, session } = useAuth();
  const household = useCurrentHousehold();
  const { households, select } = useHousehold();
  const counts = useDashboardCounts(household.id);
  const userId = useUserId();
  const conversations = useConversations(household.id, userId);
  const unreadChats = conversations.data?.filter((c) => c.unread).length;

  const confirmSignOut = () =>
    Alert.alert('Sign out?', 'You can sign back in at any time.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: () => signOut().catch(() => undefined) },
    ]);

  const badge = (n?: number) =>
    n ? (
      <View style={{ backgroundColor: colors.danger, borderRadius: 10, minWidth: 20, paddingHorizontal: 6, paddingVertical: 1, alignItems: 'center' }}>
        <Text variant="caption" style={{ color: '#FFFFFF', fontWeight: '600', fontVariant: ['tabular-nums'] }}>
          {n}
        </Text>
      </View>
    ) : undefined;

  return (
    <TabScreen hero={{ word: 'More', color: pastel.pink, icon: 'apps', sub: household.name }}>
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

      <GroupLabel>Family</GroupLabel>
      <Card style={{ paddingVertical: 0 }}>
        <ListRow icon="tv" tile={tileColors.indigo} title="Family Hub" subtitle="The day, chores, dinner and stars at a glance. Turn your phone sideways" onPress={() => router.push('/hub')} />
        <Divider inset={INSET} />
        <ListRow icon="chatbubbles" tile={tileColors.teal} title="Chat" subtitle="Family and private messages" onPress={() => router.push('/chat')} right={badge(unreadChats)} />
        <Divider inset={INSET} />
        <ListRow icon="location" tile={tileColors.blue} title="Family map" subtitle="See who’s where, only if they share" onPress={() => router.push('/family-map')} />
        <Divider inset={INSET} />
        <ListRow icon="star" tile={tileColors.orange} title="Rewards" subtitle="Points for chores, and treats to spend them on" onPress={() => router.push('/rewards')} />
        <Divider inset={INSET} />
        <ListRow icon="partly-sunny" tile={tileColors.teal} title="Weather" subtitle="Today’s forecast with family tips" onPress={() => router.push('/weather')} />
        <Divider inset={INSET} />
        {can.readNews(household.role) ? (
          <>
            <ListRow icon="globe" tile={tileColors.red} title="News" subtitle="Headlines from sources you choose" onPress={() => router.push('/news')} />
            <Divider inset={INSET} />
          </>
        ) : null}
        <ListRow icon="newspaper" tile={tileColors.indigo} title="Today in brief" subtitle="The family’s day in a few lines, ready to share" onPress={() => router.push('/digest')} />
        <Divider inset={INSET} />
        <ListRow icon="restaurant" tile={tileColors.green} title="Meal planner" subtitle="Indian, healthy and more, fitted to your family" onPress={() => router.push('/meals')} />
        <Divider inset={INSET} />
        {can.shareMemories(household.role) ? (
          <>
            <ListRow icon="images" tile={tileColors.purple} title="Memories" subtitle="Photos from trips and days out, family only" onPress={() => router.push('/memories')} />
            <Divider inset={INSET} />
          </>
        ) : null}
        <ListRow icon="book" tile={tileColors.orange} title="Family library" subtitle="Notes, links and contacts" onPress={() => router.push('/library')} />
        <Divider inset={INSET} />
        <ListRow icon="megaphone" tile={tileColors.red} title="Announcements" onPress={() => router.push('/announcements')} right={badge(counts.data?.unread_announcements)} />
        <Divider inset={INSET} />
        <ListRow icon="alarm" tile={tileColors.indigo} title="Reminders" onPress={() => router.push('/reminders')} />
        <Divider inset={INSET} />
        <ListRow icon="notifications" tile={tileColors.pink} title="Notifications" onPress={() => router.push('/notifications')} right={badge(counts.data?.unread_notifications)} />
        <Divider inset={INSET} />
        {NATIVE ? (
          <>
            <ListRow icon="scan" tile={tileColors.purple} title="Snap a document" subtitle="Letters and bills into dates and to-dos, read on your phone" onPress={() => router.push('/scan')} />
            <Divider inset={INSET} />
          </>
        ) : null}
        <ListRow icon="sparkles" tile={tileColors.purple} title="OneHome AI" subtitle={NATIVE ? 'Type or say what you need · works on your phone' : 'Type what you need and OneHome does it'} onPress={() => router.push('/assistant')} />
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

/** A small sign-off at the bottom of More, with the build so support questions are easy. */
function Footer() {
  const version = Constants.expoConfig?.version ?? '';
  return (
    <View style={{ alignItems: 'center', gap: 4, paddingTop: 8 }}>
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
