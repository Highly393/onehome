import { Stack, usePathname } from 'expo-router';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { useAuth } from '@/features/auth/auth-provider';
import { useChatRealtime } from '@/features/chat/api';
import { useHousehold } from '@/features/household/household-provider';
import { useUpcomingReminders } from '@/features/home/api';
import { useLocationHeartbeat } from '@/features/location/api';
import { SideMenuProvider } from '@/features/navigation/side-menu';
import { usePushNotifications } from '@/features/notifications/push';
import { WebDelights } from '@/features/delight/web-delights';
import { KeyKeeper } from '@/features/security/key-keeper';
import { syncReminderNotifications } from '@/features/reminders/local-notifications';
import { useAskForLocationOnce, useSkyEffect } from '@/features/weather/use-sky-effect';
import { WeatherEffects } from '@/features/weather/weather-effects';
import { fonts } from '@/theme/fonts';
import { useAppearance, useTheme } from '@/theme/theme-provider';

function ReminderSync({ userId }: { userId: string }) {
  const reminders = useUpcomingReminders(userId);
  useEffect(() => {
    const data = reminders.data;
    if (!data) return;
    const sync = () => syncReminderNotifications(data).catch(() => undefined);
    sync();
    // Also after "Allow notifications", which leaves the reminders unchanged.
    const sub = AppState.addEventListener('change', (s) => s === 'active' && sync());
    return () => sub.remove();
  }, [reminders.data]);
  return null;
}

function ChatSync({ userId }: { userId: string }) {
  useChatRealtime(userId);
  return null;
}

function LocationHeartbeat({ householdId, userId }: { householdId: string; userId: string }) {
  useLocationHeartbeat(householdId, userId);
  return null;
}

/**
 * The weather across the whole screen, over every page: live from the forecast,
 * or the one picked in Appearance. It never takes a tap.
 */
function AmbientWeather({ timezone }: { timezone: string | null }) {
  const { weather } = useAppearance();
  const pathname = usePathname();
  const effect = useSkyEffect(timezone);
  useAskForLocationOnce(weather === 'live');
  // The Family Hub paints its own sky, behind the text. Rain and dots drifting
  // over messages make them hard to read, so chats stay clear too.
  if (pathname === '/hub' || pathname.startsWith('/chat')) return null;
  return <WeatherEffects effect={effect} variant="ambient" />;
}

// A page opened by address or after a reload keeps the tabs underneath, so
// there is always a way back.
export const unstable_settings = { initialRouteName: '(tabs)' };

export default function AppLayout() {
  const { colors } = useTheme();
  const { current } = useHousehold();
  const { session } = useAuth();
  usePushNotifications(session?.user.id ?? null);

  if (!session) return null;
  return (
    <KeyKeeper userId={session.user.id} householdId={current?.id ?? null}>
      {current && session ? <ReminderSync userId={session.user.id} /> : null}
      {current && session ? <ChatSync userId={session.user.id} /> : null}
      {current && session && process.env.EXPO_OS !== 'web' ? <LocationHeartbeat householdId={current.id} userId={session.user.id} /> : null}
      <SideMenuProvider>
        <Stack
          screenOptions={{
            headerShadowVisible: false,
            headerStyle: { backgroundColor: colors.background },
            headerTintColor: colors.primary,
            headerTitleStyle: { fontFamily: fonts.semibold, color: colors.text },
            headerBackButtonDisplayMode: 'minimal',
            contentStyle: { backgroundColor: colors.background },
            // Only the Family Hub turns; it sets its own.
            orientation: 'portrait_up',
          }}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="event/[id]" options={{ title: 'Event' }} />
          <Stack.Screen name="event/edit" options={{ title: 'Event', presentation: 'modal' }} />
          <Stack.Screen name="task/[id]" options={{ title: 'Task' }} />
          <Stack.Screen name="task/edit" options={{ title: 'Task', presentation: 'modal' }} />
          <Stack.Screen name="list/[id]" options={{ title: 'List' }} />
          <Stack.Screen name="announcements" options={{ title: 'Announcements' }} />
          <Stack.Screen name="announcement/[id]" options={{ title: 'Announcement' }} />
          <Stack.Screen name="announcement/edit" options={{ title: 'Announcement', presentation: 'modal' }} />
          <Stack.Screen name="reminders" options={{ title: 'Reminders' }} />
          <Stack.Screen name="reminder/edit" options={{ title: 'Reminder', presentation: 'modal' }} />
          <Stack.Screen name="notifications" options={{ title: 'Notifications' }} />
          <Stack.Screen name="household/settings" options={{ title: 'Household' }} />
          <Stack.Screen name="household/members" options={{ title: 'Members' }} />
          <Stack.Screen name="household/member/[userId]" options={{ title: 'Member' }} />
          <Stack.Screen name="household/invite" options={{ title: 'Invite someone', presentation: 'modal' }} />
          <Stack.Screen name="household/new" options={{ title: 'New household', presentation: 'modal' }} />
          <Stack.Screen name="settings" options={{ headerShown: false, title: 'Settings' }} />
        <Stack.Screen name="profile" options={{ title: 'Your profile' }} />
          <Stack.Screen name="preferences" options={{ title: 'Notifications' }} />
          <Stack.Screen name="appearance" options={{ title: 'Appearance' }} />
          {/* The chat draws its own header. Back is an edge swipe only, so swiping a message can reply to it. */}
          <Stack.Screen name="chat/[id]" options={{ title: 'Chat', headerShown: false, fullScreenGestureEnabled: false }} />
          <Stack.Screen name="lists/index" options={{ title: 'Lists', headerShown: false }} />
          <Stack.Screen name="library/index" options={{ title: 'Family library' }} />
          <Stack.Screen name="library/[id]" options={{ title: 'Library' }} />
          <Stack.Screen name="library/edit" options={{ title: 'Library item', presentation: 'modal' }} />
          <Stack.Screen name="memories/index" options={{ title: 'Family memories' }} />
          <Stack.Screen name="memories/[id]" options={{ title: 'Memory' }} />
          <Stack.Screen name="memories/edit" options={{ title: 'Memory', presentation: 'modal' }} />
          <Stack.Screen name="security" options={{ title: 'Security & privacy' }} />
          <Stack.Screen name="digest" options={{ title: 'Today in brief' }} />
          <Stack.Screen name="meals/index" options={{ title: 'Meal plan' }} />
          <Stack.Screen name="meals/profile" options={{ title: 'Your food profile', presentation: 'modal' }} />
          <Stack.Screen name="meals/recipe/[id]" options={{ title: '' }} />
          <Stack.Screen name="meals/shop" options={{ title: 'Shopping', presentation: 'modal' }} />
          <Stack.Screen name="meals/vote" options={{ title: 'Family vote' }} />
          <Stack.Screen name="news" options={{ title: 'News' }} />
          <Stack.Screen name="weather" options={{ title: 'Weather' }} />
          <Stack.Screen name="family-map" options={{ title: 'Family map' }} />
          <Stack.Screen name="rewards/index" options={{ title: 'Rewards' }} />
          <Stack.Screen name="rewards/edit" options={{ title: 'Reward', presentation: 'modal' }} />
          <Stack.Screen name="rewards/give" options={{ title: 'Give points', presentation: 'modal' }} />
          <Stack.Screen name="credits" options={{ headerShown: false, presentation: 'fullScreenModal', animation: 'fade', title: 'Credits' }} />
          <Stack.Screen name="hub" options={{ headerShown: false, title: 'Family Hub' }} />
          <Stack.Screen name="assistant" options={{ title: 'OneHome AI' }} />
          <Stack.Screen name="scan" options={{ title: 'Snap a document', presentation: 'modal' }} />
        </Stack>
        {current ? <AmbientWeather timezone={current.timezone} /> : null}
      </SideMenuProvider>
      <WebDelights />
    </KeyKeeper>
  );
}
