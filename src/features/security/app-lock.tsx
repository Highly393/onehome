import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState, StyleSheet, View } from 'react-native';

import { BrandMark } from '@/components/brand';
import { Button, Text } from '@/components/ui';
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
 * Optional biometric app lock plus a privacy cover: while the app is in the
 * background its content is hidden, so the app switcher never shows family
 * details.
 */
export function AppLockProvider({ children }: { children: ReactNode }) {
  const { colors, spacing } = useTheme();
  const [enabled, setEnabledState] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [locked, setLocked] = useState(false);
  const [covered, setCovered] = useState(false);
  const backgroundedAt = useRef<number | null>(null);
  const prompting = useRef(false);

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

  const unlock = useCallback(async () => {
    if (prompting.current) return;
    prompting.current = true;
    try {
      if (await authenticate('Unlock OneHome')) setLocked(false);
    } finally {
      prompting.current = false;
    }
  }, []);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') {
        setCovered(false);
        if (shouldRelock(backgroundedAt.current, Date.now(), enabled)) setLocked(true);
        backgroundedAt.current = null;
      } else {
        setCovered(true);
        // The biometric prompt itself makes the app inactive; don't count that.
        if (s === 'background' && !prompting.current) backgroundedAt.current ??= Date.now();
      }
    });
    return () => sub.remove();
  }, [enabled]);

  // Prompt automatically whenever the lock appears.
  useEffect(() => {
    if (locked && !covered) unlock();
  }, [locked, covered, unlock]);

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

  return (
    <AppLockContext.Provider value={value}>
      {children}
      {!loaded || locked || covered ? (
        <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.hero, alignItems: 'center', justifyContent: 'center', gap: spacing.xl, padding: spacing.xxl }]}>
          <BrandMark size={72} onDark />
          {locked && !covered ? (
            <>
              <Text variant="heading" style={{ color: colors.onHero }}>OneHome is locked</Text>
              <Button label="Unlock" onPress={unlock} testID="app-unlock" />
            </>
          ) : null}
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
