import { ActivityIndicator, StyleSheet, View, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme/theme-provider';

import { Icon, type IconName } from './icon';
import { PressableScale } from './pressable-scale';
import { Text } from './text';
import { haptics } from '@/lib/haptics';

/** onColor and glass sit on the pastel colour floods. */
type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'onColor' | 'glass';

export interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: Variant;
  icon?: IconName;
  loading?: boolean;
  disabled?: boolean;
  size?: 'md' | 'sm';
  style?: ViewStyle;
  accessibilityHint?: string;
  testID?: string;
}

export function Button({
  label,
  onPress,
  variant = 'primary',
  icon,
  loading,
  disabled,
  size = 'md',
  style,
  accessibilityHint,
  testID,
}: ButtonProps) {
  const { colors } = useTheme();
  const palette: Record<Variant, { bg: string; pressed: string; fg: string; border?: string }> = {
    primary: { bg: colors.primary, pressed: colors.primaryPressed, fg: colors.onPrimary },
    secondary: { bg: colors.surfaceAlt, pressed: colors.surfaceAlt, fg: colors.text },
    ghost: { bg: 'transparent', pressed: colors.primarySoft, fg: colors.primary },
    danger: { bg: colors.dangerSoft, pressed: colors.dangerSoft, fg: colors.danger },
    onColor: { bg: '#FFFFFF', pressed: '#FFFFFF', fg: '#1C1C1E' },
    glass: { bg: 'rgba(255,255,255,0.26)', pressed: 'rgba(255,255,255,0.35)', fg: '#FFFFFF', border: 'rgba(255,255,255,0.5)' },
  };
  const p = palette[variant];
  const inactive = disabled || loading;

  return (
    <PressableScale
      testID={testID}
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!inactive, busy: !!loading }}
      disabled={inactive}
      scaleTo={0.96}
      onPress={() => {
        haptics.light();
        onPress();
      }}
      style={[
        styles.base,
        {
          backgroundColor: p.bg,
          borderRadius: size === 'md' ? 26 : 19,
          borderCurve: 'continuous',
          borderColor: p.border ?? 'transparent',
          minHeight: size === 'md' ? 52 : 38,
          paddingHorizontal: size === 'md' ? 22 : 14,
          opacity: inactive && !loading ? 0.45 : 1,
        },
        style,
      ]}>
      {loading ? (
        <ActivityIndicator color={p.fg} />
      ) : (
        <View style={styles.row}>
          {icon ? <Icon name={icon} size={size === 'md' ? 19 : 16} color={p.fg} /> : null}
          <Text variant="bodyStrong" style={{ color: p.fg, fontSize: size === 'md' ? 17 : 15 }}>
            {label}
          </Text>
        </View>
      )}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  base: { alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
