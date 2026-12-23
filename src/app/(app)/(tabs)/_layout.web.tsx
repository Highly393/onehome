import { Tabs } from 'expo-router/js-tabs';
import { Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, type IconName } from '@/components/ui';
import { useUserId } from '@/features/auth/auth-provider';
import { useConversations } from '@/features/chat/api';
import { useCurrentHousehold } from '@/features/household/household-provider';
import { useTheme } from '@/theme/theme-provider';

const TABS: { name: string; title: string; icon: IconName; iconActive: IconName }[] = [
  { name: '(home)', title: 'Home', icon: 'home-outline', iconActive: 'home' },
  { name: 'chat', title: 'Chats', icon: 'chatbubbles-outline', iconActive: 'chatbubbles' },
  { name: 'calendar', title: 'Calendar', icon: 'calendar-outline', iconActive: 'calendar' },
  { name: 'tasks', title: 'Tasks', icon: 'checkmark-circle-outline', iconActive: 'checkmark-circle' },
  { name: 'more', title: 'More', icon: 'grid-outline', iconActive: 'grid' },
];

export default function TabsLayout() {
  const { colors } = useTheme();
  const household = useCurrentHousehold();
  const userId = useUserId();
  const unread = useConversations(household.id, userId).data?.reduce((n, c) => n + c.unreadCount, 0);
  const insets = useSafeAreaInsets();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        animation: 'none',
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarLabelStyle: { fontSize: 10, fontWeight: '500' },
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
          height: (Platform.OS === 'ios' ? 52 : 60) + insets.bottom,
          paddingTop: 6,
        },
        sceneStyle: { backgroundColor: colors.background },
      }}>
      {TABS.map((t) => (
        <Tabs.Screen
          key={t.name}
          name={t.name}
          options={{
            title: t.title,
            tabBarBadge: t.name === 'chat' && unread ? (unread > 99 ? '99+' : unread) : undefined,
            tabBarButtonTestID: `tab-${t.name.replace(/[()]/g, '')}`,
            tabBarIcon: ({ color, focused }) => <Icon name={focused ? t.iconActive : t.icon} size={23} color={color as string} />,
          }}
        />
      ))}
    </Tabs>
  );
}
