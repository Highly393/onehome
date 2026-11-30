import * as Haptics from 'expo-haptics';
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import Animated, { FadeInUp, FadeOutUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { toUserMessage } from '@/lib/errors';
import { useTheme } from '@/theme/theme-provider';

import { Icon } from './icon';
import { Text } from './text';

type Kind = 'success' | 'error' | 'info';
interface ToastApi {
  show: (message: string, kind?: Kind) => void;
  success: (message: string) => void;
  error: (error: unknown) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<{ id: number; message: string; kind: Kind } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { colors, radius, spacing } = useTheme();
  const insets = useSafeAreaInsets();

  const show = useCallback((message: string, kind: Kind = 'info') => {
    if (timer.current) clearTimeout(timer.current);
    setToast({ id: Date.now(), message, kind });
    if (Platform.OS !== 'web') {
      Haptics.notificationAsync(
        kind === 'error' ? Haptics.NotificationFeedbackType.Error : Haptics.NotificationFeedbackType.Success,
      ).catch(() => undefined);
    }
    timer.current = setTimeout(() => setToast(null), 2800);
  }, []);

  const api = useMemo<ToastApi>(
    () => ({
      show: (m, k) => show(m, k),
      success: (m) => show(m, 'success'),
      error: (e) => show(toUserMessage(e), 'error'),
    }),
    [show],
  );

  const icon = toast?.kind === 'error' ? 'alert-circle' : toast?.kind === 'success' ? 'checkmark-circle' : 'information-circle';
  const tint = toast?.kind === 'error' ? colors.danger : colors.primary;

  return (
    <ToastContext.Provider value={api}>
      {children}
      {toast ? (
        <Animated.View
          key={toast.id}
          entering={FadeInUp.duration(220)}
          exiting={FadeOutUp.duration(180)}
          pointerEvents="none"
          style={[styles.wrap, { top: insets.top + spacing.sm }]}>
          <View
            accessibilityRole="alert"
            accessibilityLiveRegion="assertive"
            style={[styles.toast, { backgroundColor: colors.hero, borderRadius: radius.lg, padding: spacing.md }]}>
            <Icon name={icon} size={20} color={tint} />
            <Text tone="onHero" style={{ flex: 1 }}>
              {toast.message}
            </Text>
          </View>
        </Animated.View>
      ) : null}
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside ToastProvider');
  return ctx;
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 16, right: 16, alignItems: 'center' },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    maxWidth: 520,
    width: '100%',
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
});
