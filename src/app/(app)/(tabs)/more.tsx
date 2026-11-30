import { router } from 'expo-router';
import { Alert, View } from 'react-native';

import { TabHeader } from '@/components/tab-header';
import { Avatar, Card, Divider, Icon, ListRow, Screen, SectionHeader, Text } from '@/components/ui';
import { signOut } from '@/features/auth/api';
import { useAuth, useUserId } from '@/features/auth/auth-provider';
import { useConversations } from '@/features/chat/api';
import { useDashboardCounts } from '@/features/home/api';
import { useCurrentHousehold, useHousehold } from '@/features/household/household-provider';
import { roleLabels } from '@/features/household/permissions';
import { useTheme } from '@/theme/theme-provider';

export default function MoreScreen() {
  const { colors, spacing } = useTheme();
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
      <View style={{ backgroundColor: colors.primary, borderRadius: 10, paddingHorizontal: 7, paddingVertical: 1 }}>
        <Text variant="caption" style={{ color: colors.onPrimary, fontWeight: '800' }}>
          {n}
        </Text>
      </View>
    ) : undefined;

  return (
    <Screen edgeTop>
      <TabHeader title="More" />
      <Card onPress={() => router.push('/profile')} accessibilityLabel="Your profile" style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <Avatar name={profile?.display_name} color={profile?.avatar_color} size={52} />
        <View style={{ flex: 1 }}>
          <Text variant="heading">{profile?.display_name}</Text>
          <Text variant="caption" tone="textSecondary" numberOfLines={1}>
            {session?.user.email} · {roleLabels[household.role]}
          </Text>
        </View>
        <Icon name="chevron-forward" size={18} color={colors.textMuted} />
      </Card>

      <SectionHeader title="Family" />
      <Card style={{ paddingVertical: spacing.xs }}>
        <ListRow icon="chatbubbles-outline" title="Chat" subtitle="Family and private messages" onPress={() => router.push('/chat')} right={badge(unreadChats)} />
        <Divider />
        <ListRow icon="library-outline" title="Family library" subtitle="Notes, links and contacts" onPress={() => router.push('/library')} />
        <Divider />
        <ListRow icon="megaphone-outline" title="Announcements" onPress={() => router.push('/announcements')} right={badge(counts.data?.unread_announcements)} />
        <Divider />
        <ListRow icon="alarm-outline" title="Reminders" onPress={() => router.push('/reminders')} />
        <Divider />
        <ListRow icon="notifications-outline" title="Notifications" onPress={() => router.push('/notifications')} right={badge(counts.data?.unread_notifications)} />
        <Divider />
        <ListRow icon="sparkles-outline" title="OneHome AI" subtitle="Coming later · not yet active" onPress={() => router.push('/assistant')} />
      </Card>

      <SectionHeader title="Household" />
      <Card style={{ paddingVertical: spacing.xs }}>
        <ListRow icon="home-outline" title={household.name} subtitle="Settings, members & invitations" onPress={() => router.push('/household/settings')} />
        <Divider />
        <ListRow icon="people-outline" title="Members" subtitle={`${household.members.length} ${household.members.length === 1 ? 'person' : 'people'}`} onPress={() => router.push('/household/members')} />
        {households.length > 1
          ? households
              .filter((h) => h.id !== household.id)
              .map((h) => (
                <View key={h.id}>
                  <Divider />
                  <ListRow icon="swap-horizontal-outline" title={`Switch to ${h.name}`} subtitle={roleLabels[h.role]} onPress={() => select(h.id)} />
                </View>
              ))
          : null}
        <Divider />
        <ListRow icon="key-outline" title="Join another household" onPress={() => router.push('/join')} />
        <Divider />
        <ListRow icon="add-circle-outline" title="Create another household" onPress={() => router.push('/household/new')} />
      </Card>

      <SectionHeader title="Account" />
      <Card style={{ paddingVertical: spacing.xs }}>
        <ListRow icon="options-outline" title="Notification preferences" onPress={() => router.push('/preferences')} />
        <Divider />
        <ListRow icon="lock-closed-outline" title="Security & privacy" subtitle="App lock, your data, delete account" onPress={() => router.push('/security')} />
        <Divider />
        <ListRow icon="log-out-outline" title="Sign out" destructive onPress={confirmSignOut} />
      </Card>
      <Text variant="caption" tone="textMuted" align="center">
        OneHome · Private to your household
      </Text>
    </Screen>
  );
}
