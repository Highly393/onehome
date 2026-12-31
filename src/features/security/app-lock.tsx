import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';

import { BrandMark } from '@/components/brand';
import { useAuth } from '@/features/auth/auth-provider';
import { useHousehold } from '@/features/household/household-provider';
import { SwipeToOpen } from '@/features/security/swipe-to-open';
import { useTheme } from '@/theme/theme-provider';

const KEY = 'onehome.appLock';
/** How long the app may sit in the background before it locks again. */
export const RELOCK_AFTER_MS = 30_000;

interface AppLockState {
  enabled: boolean;
  /** Turns the lock on (after a successful biometric check) or off. */
  setEnabled: (on: boolean) => Promise<{ ok: boolean; reason?: string }>;
}

const AppLockContext = createContext<AppLockState | null>(null);

export async function biometricsAvailable(): Promise<{ ok: boolean; reason?: string }> {
  const hardware = await LocalAuthentication.hasHardwareAsync();
  if (!hardware) return { ok: false, reason: 'This device has no Face ID, Touch ID or fingerprint sensor.' };
  const enrolled = await LocalAuthentication.isEnrolledAsync();
  if (!enrolled) return { ok: false, reason: 'Set up Face ID, Touch ID or a fingerprint in your device settings first.' };
  return { ok: true };
}

async function authenticate(prompt: string): Promise<boolean> {
  const res = await LocalAuthentication.authenticateAsync({
    promptMessage: prompt,
    cancelLabel: 'Cancel',
    // Allows the device passcode as a fallback so nobody is locked out.
    disableDeviceFallback: false,
  });
  return res.success;
}

/** Decides whether returning from the background should show the lock. */
export function shouldRelock(backgroundedAt: number | null, now: number, enabled: boolean): boolean {
  return enabled && backgroundedAt !== null && now - backgroundedAt >= RELOCK_AFTER_MS;
}

/**
 * The swipe-up welcome screen, the optional biometric app lock, and a privacy
 * cover: while the app is in the background its content is hidden, so the app
 * switcher never shows family details.
 *
 * The welcome screen appears when OneHome starts and right after signing in.
 * With app lock on, it also appears after the app has been away for a while,
 * and swiping up asks for Face ID / Touch ID before opening.
 */
export function AppLockProvider({ children }: { children: ReactNode }) {
  const { colors, spacing } = useTheme();
  const { session, initializing, profile, profileLoading } = useAuth();
  const { households, loading: householdsLoading } = useHousehold();
  const [enabled, setEnabledState] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [locked, setLocked] = useState(false);
  const [covered, setCovered] = useState(false);
  const [welcome, setWelcome] = useState(true);
  const backgroundedAt = useRef<number | null>(null);
  const prompting = useRef(false);
  const progress = useSharedValue(0);

  useEffect(() => {
    SecureStore.getItemAsync(KEY)
      .then((v) => {
        const on = v === '1';
        setEnabledState(on);
        setLocked(on); // lock on cold start
      })
      .catch(() => undefined)
      .finally(() => setLoaded(true));
  }, []);

  // Signing in (or switching account) shows the welcome screen again.
  const userId = session?.user.id ?? null;
  const lastUser = useRef(userId);
  useEffect(() => {
    if (userId && userId !== lastUser.current) setWelcome(true);
    lastUser.current = userId;
  }, [userId]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') {
        setCovered(false);
        if (shouldRelock(backgroundedAt.current, Date.now(), enabled)) setLocked(true);
        backgroundedAt.current = null;
      } else {
        // Face ID's own prompt makes the app inactive; don't cover for that.
        if (!prompting.current || s === 'background') setCovered(true);
        // The biometric prompt itself makes the app inactive; don't count that.
        if (s === 'background' && !prompting.current) backgroundedAt.current ??= Date.now();
      }
    });
    return () => sub.remove();
  }, [enabled]);

  const unlock = useCallback(async () => {
    if (prompting.current) return false;
    prompting.current = true;
    try {
      return await authenticate('Unlock OneHome');
    } finally {
      prompting.current = false;
    }
  }, []);

  const setEnabled = useCallback(async (on: boolean) => {
    if (on) {
      const avail = await biometricsAvailable();
      if (!avail.ok) return avail;
      prompting.current = true;
      const ok = await authenticate('Turn on app lock').finally(() => {
        prompting.current = false;
      });
      if (!ok) return { ok: false, reason: 'App lock was not turned on.' };
    }
    await SecureStore.setItemAsync(KEY, on ? '1' : '0');
    setEnabledState(on);
    return { ok: true };
  }, []);

  const value = useMemo(() => ({ enabled, setEnabled }), [enabled, setEnabled]);

  const signedIn = !!session;
  const authReady = !initializing && (!signedIn || (!profileLoading && !householdsLoading));
  const inApp = signedIn && authReady && households.length > 0 && !!profile?.onboarded_at;
  const gate = loaded && signedIn && authReady && (inApp ? welcome || locked : locked);
  const showGate = gate && !covered;

  // Each time the welcome screen comes back, it starts closed.
  useEffect(() => {
    if (gate) progress.set(0);
  }, [gate, progress]);

  const onSwiped = useCallback(async () => (locked ? unlock() : true), [locked, unlock]);
  const onOpened = useCallback(() => {
    setLocked(false);
    setWelcome(false);
  }, []);

  // The home screen settles into place as the welcome screen lifts away.
  const behind = useAnimatedStyle(() => {
    if (!showGate) return { transform: [], opacity: 1 };
    const p = progress.get();
    return { transform: [{ scale: 0.92 + 0.08 * p }], opacity: 0.4 + 0.6 * p };
  }, [showGate]);

  return (
    <AppLockContext.Provider value={value}>
      <Animated.View style={[{ flex: 1 }, behind]}>{children}</Animated.View>
      {showGate ? (
        <SwipeToOpen name={profile?.display_name} progress={progress} onSwiped={onSwiped} onOpened={onOpened} />
      ) : null}
      {!loaded || covered || (signedIn && !authReady && (welcome || locked)) ? (
        <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.hero, alignItems: 'center', justifyContent: 'center', gap: spacing.xl, padding: spacing.xxl }]}>
          <BrandMark size={72} onDark />
        </View>
      ) : null}
    </AppLockContext.Provider>
  );
}

export function useAppLock(): AppLockState {
  const ctx = useContext(AppLockContext);
  if (!ctx) throw new Error('useAppLock must be used inside AppLockProvider');
  return ctx;
}
