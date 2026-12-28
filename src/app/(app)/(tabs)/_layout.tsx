import { Tabs } from 'expo-router/js-tabs';

import { useUserId } from '@/features/auth/auth-provider';
import { useConversations } from '@/features/chat/api';
import { useDashboardCounts } from '@/features/home/api';
import { useCurrentHousehold } from '@/features/household/household-provider';
import { GlassTabBar, type GlassTab } from '@/features/navigation/glass-tab-bar';
import { useTheme } from '@/theme/theme-provider';

const TABS: GlassTab[] = [
  { name: '(home)', title: 'Home', icon: 'home-outline', iconActive: 'home' },
  { name: 'chat', title: 'Chats', icon: 'chatbubbles-outline', iconActive: 'chatbubbles' },
  { name: 'calendar', title: 'Calendar', icon: 'calendar-outline', iconActive: 'calendar' },
  { name: 'tasks', title: 'Tasks', icon: 'checkmark-circle-outline', iconActive: 'checkmark-circle' },
  { name: 'more', title: 'More', icon: 'grid-outline', iconActive: 'grid' },
];

/** The five tabs under one floating glass bar, the same on phones and the web. */
export default function TabsLayout() {
  const { colors } = useTheme();
  const household = useCurrentHousehold();
  const userId = useUserId();
  const unread = useConversations(household.id, userId).data?.reduce((n, c) => n + c.unreadCount, 0);
  const announcements = useDashboardCounts(household.id).data?.unread_announcements;
  const badges: Record<string, number | undefined> = { chat: unread, more: announcements };
  const tabs = TABS.map((t) => ({ ...t, badge: badges[t.name] }));

  return (
    <Tabs
      screenOptions={{ headerShown: false, animation: 'none', sceneStyle: { backgroundColor: colors.background } }}
      tabBar={({ state, emitter, navigateToTab }) => (
        <GlassTabBar
          tabs={tabs}
          index={Math.max(0, TABS.findIndex((t) => t.name === state.routes[state.index]?.name))}
          onSelect={(i) => {
            const route = state.routes.find((r) => r.name === TABS[i]?.name);
            if (!route) return;
            const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (route.key !== state.routes[state.index]?.key && !event.defaultPrevented) navigateToTab(route.key);
          }}
        />
      )}>
      {TABS.map((t) => (
        <Tabs.Screen key={t.name} name={t.name} options={{ title: t.title }} />
      ))}
    </Tabs>
  );
}
