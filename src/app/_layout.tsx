import { QueryClient, focusManager, onlineManager, useQueryClient } from '@tanstack/react-query';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider as NavThemeProvider, usePathname, router } from 'expo-router';
import * as Linking from 'expo-linking';
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ToastProvider, useToast } from '@/components/ui';
import { authErrorFromUrl, clearAuthParamsFromAddressBar, exchangeCodeFromUrl } from '@/features/auth/api';
import { AuthProvider, useAuth } from '@/features/auth/auth-provider';
import { HouseholdProvider, useHousehold } from '@/features/household/household-provider';
import { inviteCodeFromUrl, usePendingInvite } from '@/features/household/pending-invite';
import { BrandIntro } from '@/features/intro/brand-intro';
import { configureNotifications } from '@/features/reminders/local-notifications';
import { AppLockProvider } from '@/features/security/app-lock';
import { installCrashReporting, setCrashScreen } from '@/lib/crash-report';
import { CACHE_MAX_AGE, CACHE_VERSION, queryPersister, shouldPersist } from '@/lib/query-cache';
import { installWebAlert } from '@/lib/web-alert';
import { FONT_FILES } from '@/theme/fonts';
import { ThemeProvider, useTheme } from '@/theme/theme-provider';

SplashScreen.preventAutoHideAsync().catch(() => undefined);
configureNotifications();
installCrashReporting();
installWebAlert();

// Refetch when the app returns to the foreground.
focusManager.setEventListener((handleFocus) => {
  const sub = AppState.addEventListener('change', (s) => handleFocus(s === 'active'));
  return () => sub.remove();
});
onlineManager.setOnline(true);

export default function RootLayout() {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          // Cached data shows straight away (even offline) while fresh data loads.
          queries: { staleTime: 30_000, gcTime: CACHE_MAX_AGE, retry: 1, networkMode: 'offlineFirst' },
          // With no signal a save fails and says so, instead of waiting unseen
          // and then arriving once for every extra tap.
          mutations: { retry: 0, networkMode: 'always' },
        },
      }),
  );

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ThemeProvider>
          <PersistQueryClientProvider
            client={queryClient}
            persistOptions={{ persister: queryPersister, maxAge: CACHE_MAX_AGE, buster: CACHE_VERSION, dehydrateOptions: { shouldDehydrateQuery: shouldPersist } }}>
            <AuthProvider>
              <HouseholdProvider>
                <ToastProvider>
                  <AppLockProvider>
                    <RootNavigator />
                  </AppLockProvider>
                </ToastProvider>
              </HouseholdProvider>
            </AuthProvider>
          </PersistQueryClientProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function RootNavigator() {
  const pathname = usePathname();
  useEffect(() => setCrashScreen(pathname), [pathname]);
  const { session, initializing, profile, profileLoading, recovering } = useAuth();
  const { households, loading: householdsLoading } = useHousehold();
  const theme = useTheme();
  const url = Linking.useLinkingURL();
  const queryClient = useQueryClient();
  const toast = useToast();

  // Drop every cached household record as soon as the session ends.
  // Wait until the session check finishes so the offline cache isn't wiped on launch.
  const userId = session?.user.id;
  useEffect(() => {
    if (!initializing && !userId) queryClient.clear();
  }, [initializing, userId, queryClient]);

  // Email confirmation / password recovery links carry a PKCE code.
  // On the web, the address bar is the only place a link's error shows up, so surface it.
  useEffect(() => {
    if (!url) return;
    const linkError = authErrorFromUrl(url);
    if (linkError) {
      toast.error(linkError);
      clearAuthParamsFromAddressBar();
      return;
    }
    // An invitation link has a ?code= too, but it isn't a sign-in code.
    if (/[?&]code=/.test(url) && !inviteCodeFromUrl(url)) {
      exchangeCodeFromUrl(url).catch(() => {
        // Usually a confirmation link opened in a different browser (e.g. Gmail opens
        // Safari, but they signed up inside Instagram). The email is confirmed anyway.
        if (Platform.OS !== 'web') return;
        if (url.includes('reset-password')) toast.error('Open the reset link in the same browser you asked from, or ask for a new one.');
        else toast.show('Your email is confirmed. Please sign in to continue.', 'info');
      });
    }
  }, [url, toast]);

  const [fontsLoaded, fontError] = useFonts(FONT_FILES);
  const ready = (fontsLoaded || !!fontError) && !initializing && (!session || (!profileLoading && !householdsLoading));
  useEffect(() => {
    if (ready) SplashScreen.hideAsync().catch(() => undefined);
  }, [ready]);
  usePendingInvite(url, { ready, signedIn: !!session && !recovering });

  // A recovery link is exchanged after the first screen has rendered signed out,
  // which drops the protected /reset-password route. Go back to it once the
  // session arrives, or the router lands on a public screen such as /demo.
  const signedInForRecovery = !!session;
  useEffect(() => {
    if (ready && signedInForRecovery && recovering) router.replace('/reset-password');
  }, [ready, signedInForRecovery, recovering]);

  if (!ready) return null;

  const signedIn = !!session;
  const needsOnboarding = signedIn && (households.length === 0 || !profile?.onboarded_at);
  const navTheme = theme.scheme === 'dark' ? DarkTheme : DefaultTheme;

  return (
    <NavThemeProvider
      value={{
        ...navTheme,
        colors: {
          ...navTheme.colors,
          background: theme.colors.background,
          card: theme.colors.background,
          primary: theme.colors.primary,
          text: theme.colors.text,
          border: theme.colors.border,
        },
      }}>
      <StatusBar style={theme.scheme === 'dark' ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerShown: false,
          animation: Platform.OS === 'android' ? 'fade_from_bottom' : 'default',
          contentStyle: { backgroundColor: theme.colors.background },
          // app.json allows every direction so the Family Hub can turn; everything else stays upright.
          orientation: 'portrait_up',
        }}>
        <Stack.Protected guard={!signedIn}>
          <Stack.Screen name="(auth)" />
        </Stack.Protected>
        <Stack.Protected guard={signedIn && recovering}>
          <Stack.Screen name="reset-password" />
        </Stack.Protected>
        <Stack.Protected guard={signedIn && !recovering && needsOnboarding}>
          <Stack.Screen name="(onboarding)" />
        </Stack.Protected>
        <Stack.Protected guard={signedIn && !recovering && !needsOnboarding}>
          <Stack.Screen name="(app)" />
        </Stack.Protected>
        <Stack.Screen name="demo" options={{ headerShown: false }} />
        <Stack.Screen name="privacy" options={{ presentation: 'modal', headerShown: true, title: 'Privacy policy' }} />
        <Stack.Screen name="terms" options={{ presentation: 'modal', headerShown: true, title: 'Terms of use' }} />
        <Stack.Protected guard={signedIn && !recovering}>
          <Stack.Screen name="join" options={{ presentation: 'modal', headerShown: true, title: 'Join a household' }} />
        </Stack.Protected>
      </Stack>
      <BrandIntro />
    </NavThemeProvider>
  );
}
