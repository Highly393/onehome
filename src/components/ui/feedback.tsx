import { useEffect, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

import { toUserMessage } from '@/lib/errors';
import { useTheme } from '@/theme/theme-provider';

import { Blob } from './blob';
import { Button } from './button';
import { Icon, type IconName } from './icon';
import { Scene, type SceneName } from './scene';
import { Text } from './text';

export function EmptyState({
  icon,
  scene,
  title,
  message,
  actionLabel,
  onAction,
}: {
  icon: IconName;
  /** A little 3D scene to show in place of the icon. */
  scene?: SceneName;
  title: string;
  message?: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const { colors, spacing } = useTheme();
  return (
    <View style={[styles.center, { paddingVertical: spacing.xxxl, gap: spacing.md }]}>
      {scene ? (
        <Scene name={scene} size={184} replay style={{ marginTop: -spacing.lg }} />
      ) : (
        <View style={styles.blobWrap}>
          <Blob size={84} color={colors.primarySoft} secondColor={colors.primarySoft} style={StyleSheet.absoluteFill} />
          <Icon name={icon} size={30} color={colors.primary} />
        </View>
      )}
      <Text variant="heading" align="center">
        {title}
      </Text>
      {message ? (
        <Text tone="textSecondary" align="center" style={{ maxWidth: 300 }}>
          {message}
        </Text>
      ) : null}
      {actionLabel && onAction ? <Button label={actionLabel} onPress={onAction} size="sm" icon="add" /> : null}
    </View>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const { colors, radius, spacing } = useTheme();
  return (
    <View style={[styles.center, { paddingVertical: spacing.xxl, gap: spacing.md }]} accessibilityRole="alert">
      <View style={{ backgroundColor: colors.dangerSoft, borderRadius: radius.xl, padding: spacing.md }}>
        <Icon name="cloud-offline-outline" size={24} color={colors.danger} />
      </View>
      <Text tone="textSecondary" align="center" style={{ maxWidth: 300 }}>
        {message}
      </Text>
      {onRetry ? <Button label="Try again" onPress={onRetry} variant="secondary" size="sm" icon="refresh" /> : null}
    </View>
  );
}

export function Skeleton({ height = 16, width = '100%', radius: r }: { height?: number; width?: number | `${number}%`; radius?: number }) {
  const { colors, radius } = useTheme();
  const opacity = useSharedValue(0.5);
  useEffect(() => {
    opacity.value = withRepeat(withTiming(1, { duration: 750 }), -1, true);
  }, [opacity]);
  const style = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return (
    <Animated.View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[{ height, width, borderRadius: r ?? radius.sm, backgroundColor: colors.surfaceAlt }, style]}
    />
  );
}

export function SkeletonList({ rows = 4 }: { rows?: number }) {
  const { spacing } = useTheme();
  return (
    <View style={{ gap: spacing.md }} accessibilityLabel="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} height={64} radius={16} />
      ))}
    </View>
  );
}

/** Renders loading / error / empty / content for a query in one place. */
export function QueryState<T>({
  query,
  empty,
  isEmpty,
  children,
  skeletonRows,
}: {
  query: { data: T | undefined; isPending: boolean; error: unknown; refetch: () => unknown };
  isEmpty?: (data: T) => boolean;
  empty?: ReactNode;
  children: (data: T) => ReactNode;
  skeletonRows?: number;
}) {
  if (query.isPending) return <SkeletonList rows={skeletonRows} />;
  if (query.error || query.data === undefined) {
    return <ErrorState message={toUserMessage(query.error)} onRetry={() => query.refetch()} />;
  }
  if (isEmpty?.(query.data) && empty) return <>{empty}</>;
  return <>{children(query.data)}</>;
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  blobWrap: { width: 84, height: 84, alignItems: 'center', justifyContent: 'center' },
});
