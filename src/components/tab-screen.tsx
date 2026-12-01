import { Stack } from 'expo-router';
import type { ReactNode } from 'react';
import { RefreshControl, ScrollView } from 'react-native';

import { Icon, PressableScale, type IconName } from '@/components/ui';
import { useTheme } from '@/theme/theme-provider';
import { haptics } from '@/lib/haptics';

/** Native stack for a tab: iOS large title that collapses into a blurred bar as you scroll. */
export function TabStack({ title }: { title: string }) {
  const { colors } = useTheme();
  const ios = process.env.EXPO_OS === 'ios';
  return (
    <Stack
      screenOptions={{
        headerLargeTitleEnabled: true,
        headerTransparent: ios,
        headerBlurEffect: ios ? 'systemChromeMaterial' : undefined,
        headerShadowVisible: false,
        headerLargeTitleShadowVisible: false,
        headerLargeStyle: { backgroundColor: 'transparent' },
        headerStyle: ios ? undefined : { backgroundColor: colors.background },
        headerTitleStyle: { color: colors.text },
        headerLargeTitleStyle: { color: colors.text },
        headerTintColor: colors.primary,
        contentStyle: { backgroundColor: colors.background },
      }}>
      <Stack.Screen name="index" options={{ title }} />
    </Stack>
  );
}

/**
 * Scroll container for tab roots. It must be the first view in the screen so the
 * native large title can track it.
 */
export function TabScreen({
  children,
  onRefresh,
  refreshing = false,
}: {
  children: ReactNode;
  onRefresh?: () => void;
  refreshing?: boolean;
}) {
  const { colors, spacing } = useTheme();
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentInsetAdjustmentBehavior="automatic"
      automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingHorizontal: spacing.xl, paddingTop: spacing.sm, paddingBottom: spacing.huge, gap: spacing.lg }}
      refreshControl={
        onRefresh ? (
          <RefreshControl
            refreshing={refreshing}
            tintColor={colors.textMuted}
            onRefresh={() => {
              haptics.light();
              onRefresh();
            }}
          />
        ) : undefined
      }>
      {children}
    </ScrollView>
  );
}

/** A round toolbar button for the navigation bar (gets the glass treatment on iOS 26). */
export function HeaderButton({ icon, label, onPress, testID }: { icon: IconName; label: string; onPress: () => void; testID?: string }) {
  const { colors } = useTheme();
  return (
    <PressableScale testID={testID} accessibilityLabel={label} onPress={onPress} hitSlop={8} scaleTo={0.9} haptic style={{ width: 34, height: 34, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={icon} size={26} color={colors.primary} />
    </PressableScale>
  );
}
