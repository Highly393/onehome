import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';

import { EASE_OUT, EASE_POP } from '@/theme/motion';
import { motion } from '@/theme/tokens';

import { useTheme } from '@/theme/theme-provider';

import { DotRule } from './dots';
import { Icon, type IconName } from './icon';
import { PressableScale } from './pressable-scale';
import { Text } from './text';
import { haptics } from '@/lib/haptics';

const tick = () => {
  haptics.select();
};

export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  const { colors, scheme } = useTheme();
  const [width, setWidth] = useState(0);
  const index = Math.max(0, options.findIndex((o) => o.value === value));
  const segment = width ? (width - 4) / options.length : 0;
  return (
    <View
      accessibilityRole="tablist"
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={[styles.segment, { backgroundColor: colors.surfaceAlt, borderRadius: 11, borderCurve: 'continuous' }]}>
      {segment ? (
        // The thumb slides between segments like UISegmentedControl's.
        <Animated.View
          pointerEvents="none"
          style={{
            position: 'absolute',
            top: 2,
            bottom: 2,
            left: 2,
            width: segment,
            borderRadius: 9,
            borderCurve: 'continuous',
            backgroundColor: scheme === 'dark' ? '#636366' : '#FFFFFF',
            boxShadow: '0 3px 8px rgba(0,0,0,0.12), 0 1px 1px rgba(0,0,0,0.04)',
            transform: [{ translateX: index * segment }],
            transitionProperty: 'transform',
            transitionDuration: 220,
            transitionTimingFunction: EASE_OUT,
          }}
        />
      ) : null}
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => {
              if (!active) tick();
              onChange(o.value);
            }}
            style={styles.segmentItem}>
            <Text variant="caption" style={{ fontWeight: active ? '600' : '500', color: colors.text }}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Chip({
  label,
  selected,
  onPress,
  icon,
  color,
}: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  icon?: IconName;
  color?: string;
}) {
  const { colors, radius } = useTheme();
  const tint = color ?? colors.primary;
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityState={{ selected: !!selected }}
      disabled={!onPress}
      onPress={() => {
        tick();
        onPress?.();
      }}
      style={[
        styles.chip,
        {
          borderRadius: radius.pill,
          backgroundColor: selected ? tint : colors.surface,
          borderColor: selected ? tint : colors.border,
        },
      ]}>
      {icon ? <Icon name={icon} size={14} color={selected ? '#FFFFFF' : colors.textSecondary} /> : null}
      <Text variant="caption" style={{ color: selected ? '#FFFFFF' : colors.textSecondary }}>
        {label}
      </Text>
    </Pressable>
  );
}

export function ChipRow({ children }: { children: ReactNode }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
      {children}
    </ScrollView>
  );
}

export function Checkbox({ checked, onToggle, label }: { checked: boolean; onToggle: () => void; label: string }) {
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      accessibilityLabel={label}
      hitSlop={10}
      onPress={() => {
        // Completing something deserves a firmer tap than un-ticking it.
        if (checked) haptics.select();
        else haptics.medium();
        onToggle();
      }}>
      <Animated.View
        style={[
          styles.check,
          {
            borderColor: checked ? colors.primary : colors.textMuted,
            backgroundColor: checked ? colors.primary : 'transparent',
            transitionProperty: ['backgroundColor', 'borderColor'],
            transitionDuration: motion.quick,
          },
        ]}>
        <Animated.View
          style={{
            opacity: checked ? 1 : 0,
            transform: [{ scale: checked || reduced ? 1 : 0.5 }],
            transitionProperty: ['opacity', 'transform'],
            transitionDuration: 260,
            transitionTimingFunction: EASE_POP,
          }}>
          <Icon name="checkmark" size={15} color={colors.onPrimary} />
        </Animated.View>
      </Animated.View>
    </Pressable>
  );
}

export function ListRow({
  icon,
  iconColor,
  title,
  subtitle,
  right,
  onPress,
  destructive,
  tile,
}: {
  icon?: IconName;
  iconColor?: string;
  /** Solid tile colour for the icon, like the Settings app. */
  tile?: string;
  title: string;
  subtitle?: string;
  right?: ReactNode;
  onPress?: () => void;
  destructive?: boolean;
}) {
  const { colors, radius, spacing } = useTheme();
  const tint = destructive ? colors.danger : (iconColor ?? colors.primary);
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={subtitle ? `${title}, ${subtitle}` : title}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        { paddingVertical: spacing.md - 1, marginHorizontal: -spacing.lg, paddingHorizontal: spacing.lg, backgroundColor: pressed ? colors.surfaceAlt : 'transparent' },
      ]}>
      {icon ? (
        tile ? (
          // iOS Settings-style tile: a solid rounded square with a white glyph.
          <View style={[styles.rowIcon, { backgroundColor: tile, borderRadius: 8, borderCurve: 'continuous', width: 30, height: 30 }]}>
            <Icon name={icon} size={17} color="#FFFFFF" />
          </View>
        ) : (
          <View style={[styles.rowIcon, { backgroundColor: destructive ? colors.dangerSoft : colors.primarySoft, borderRadius: radius.sm, borderCurve: 'continuous' }]}>
            <Icon name={icon} size={18} color={tint} />
          </View>
        )
      ) : null}
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="body" tone={destructive ? 'danger' : 'text'} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text variant="caption" tone="textSecondary" numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right ?? null}
      {onPress && !destructive ? <Icon name="chevron-forward" size={16} color={colors.textMuted} /> : null}
    </Pressable>
  );
}

export function SwitchRow({
  title,
  subtitle,
  value,
  onChange,
  disabled,
}: {
  title: string;
  subtitle?: string;
  value: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <ListRow
      title={title}
      subtitle={subtitle}
      right={
        <Switch
          accessibilityLabel={title}
          value={value}
          disabled={disabled}
          onValueChange={onChange}
          trackColor={{ true: colors.primary, false: colors.border }}
          thumbColor="#FFFFFF"
        />
      }
    />
  );
}

export function SectionHeader({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return (
    <View style={styles.sectionHeader}>
      <Text variant="title" accessibilityRole="header" style={{ fontSize: 23, lineHeight: 27, fontFamily: 'Doto_900Black' }}>
        {title}
      </Text>
      <DotRule style={{ flex: 1, marginHorizontal: 12, marginTop: 3 }} />
      {action && onAction ? (
        <PressableScale onPress={onAction} hitSlop={10} accessibilityLabel={action}>
          <Text tone="primary">{action}</Text>
        </PressableScale>
      ) : null}
    </View>
  );
}

/** Hairline separator. `inset` lines it up with row text, past the icon, as iOS does. */
export function Divider({ inset = 0 }: { inset?: number }) {
  const { colors } = useTheme();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginLeft: inset }} />;
}

const styles = StyleSheet.create({
  segment: { flexDirection: 'row', padding: 2 },
  segmentItem: { flex: 1, alignItems: 'center', paddingVertical: 7 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 13, paddingVertical: 7, borderWidth: StyleSheet.hairlineWidth },
  chipRow: { gap: 8, paddingRight: 8 },
  check: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowIcon: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10 },
});
