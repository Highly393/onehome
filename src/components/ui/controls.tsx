import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withSpring, withTiming } from 'react-native-reanimated';

import { EASE_POP } from '@/theme/motion';
import { motion } from '@/theme/tokens';

import { useTheme } from '@/theme/theme-provider';

import { DotBurst } from './dot-burst';
import { DotRule } from './dots';
import { Icon, type IconName } from './icon';
import { PressableScale } from './pressable-scale';
import { Text } from './text';
import { haptics } from '@/lib/haptics';

const tick = () => {
  haptics.select();
};

/** The highlight's front edge races ahead; the back edge catches up and settles. */
const LEAD = { duration: 170 } as const;
const CATCH_UP = { damping: 15, stiffness: 260, mass: 0.7 } as const;

/**
 * A glass track with a highlight that stretches to the option you tap, then snaps into
 * place. Each end of the highlight moves on its own, which is what makes it stretch.
 */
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
  const reduced = useReducedMotion();
  const dark = scheme === 'dark';
  const [width, setWidth] = useState(0);
  const index = Math.max(0, options.findIndex((o) => o.value === value));
  const segment = width ? (width - PAD * 2) / options.length : 0;
  const left = useSharedValue(0);
  const right = useSharedValue(0);
  const placed = useRef<{ index: number; segment: number } | null>(null);

  useEffect(() => {
    if (!segment) return;
    const from = placed.current;
    placed.current = { index, segment };
    const l = PAD + index * segment;
    const r = l + segment;
    // Appearing, turning the phone and Reduce Motion all place it without a stretch.
    if (!from || from.segment !== segment || reduced) {
      left.set(l);
      right.set(r);
    } else if (index > from.index) {
      right.set(withTiming(r, LEAD));
      left.set(withDelay(70, withSpring(l, CATCH_UP)));
    } else if (index < from.index) {
      left.set(withTiming(l, LEAD));
      right.set(withDelay(70, withSpring(r, CATCH_UP)));
    }
  }, [index, segment, reduced, left, right]);

  // Pulled long, it also gets a touch thinner, as if it were made of something.
  const thumb = useAnimatedStyle(() => {
    const w = Math.max(0, right.get() - left.get());
    const stretch = segment ? Math.max(0, Math.min(1, w / segment - 1)) : 0;
    return { width: w, transform: [{ translateX: left.get() }, { scaleY: 1 - stretch * 0.1 }] };
  });

  return (
    <View
      testID="segmented"
      accessibilityRole="tablist"
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={[
        styles.segment,
        {
          backgroundColor: dark ? 'rgba(255,255,255,0.1)' : 'rgba(40,24,70,0.08)',
          boxShadow: dark ? 'inset 0 1px 2px rgba(0,0,0,0.4), inset 0 -1px 0 rgba(255,255,255,0.08)' : 'inset 0 1px 2px rgba(40,24,70,0.1), inset 0 -1px 0 rgba(255,255,255,0.7)',
        },
      ]}>
      {segment ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.segmentThumb,
            {
              backgroundColor: dark ? 'rgba(255,255,255,0.24)' : '#FFFFFF',
              boxShadow: dark
                ? 'inset 0 1px 0 rgba(255,255,255,0.28), 0 3px 8px rgba(0,0,0,0.3)'
                : 'inset 0 -1px 1px rgba(40,24,70,0.06), 0 3px 8px rgba(40,24,70,0.16)',
            },
            thumb,
          ]}
        />
      ) : null}
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            aria-selected={active}
            onPress={() => {
              if (!active) tick();
              onChange(o.value);
            }}
            style={styles.segmentItem}>
            <Text variant="caption" numberOfLines={1} style={{ fontWeight: active ? '600' : '500', color: colors.text }}>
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
  // Counts the ticks made here, so rows that were already done stay quiet.
  const [ticks, setTicks] = useState(0);
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      accessibilityLabel={label}
      hitSlop={10}
      onPress={() => {
        // Completing something deserves a firmer tap than un-ticking it.
        if (checked) haptics.select();
        else {
          haptics.medium();
          setTicks((n) => n + 1);
        }
        onToggle();
      }}>
      {ticks && checked ? <DotBurst key={ticks} color={colors.primary} size={58} /> : null}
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
  // A row that only holds a switch must not be a disabled button: screen
  // readers would treat the switch inside as disabled too.
  const rowStyle = (pressed: boolean) => [
    styles.row,
    { paddingVertical: spacing.md - 1, marginHorizontal: -spacing.lg, paddingHorizontal: spacing.lg, backgroundColor: pressed ? colors.surfaceAlt : 'transparent' },
  ];
  const content = (
    <>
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
    </>
  );
  if (!onPress) return <View style={rowStyle(false)}>{content}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={subtitle ? `${title}, ${subtitle}` : title}
      onPress={onPress}
      style={({ pressed }) => rowStyle(pressed)}>
      {content}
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
      <Text variant="title" accessibilityRole="header" style={{ fontFamily: 'Doto_900Black' }}>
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

const PAD = 3;

const styles = StyleSheet.create({
  segment: { flexDirection: 'row', padding: PAD, borderRadius: 22 },
  segmentThumb: { position: 'absolute', top: PAD, bottom: PAD, left: 0, borderRadius: 19 },
  segmentItem: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 38, paddingHorizontal: 4 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 13, paddingVertical: 7, borderWidth: StyleSheet.hairlineWidth },
  chipRow: { gap: 8, paddingRight: 8 },
  check: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowIcon: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10 },
});
