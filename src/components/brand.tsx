import { StyleSheet, View } from 'react-native';

import { Icon } from '@/components/ui';
import { Text } from '@/components/ui/text';
import { useTheme } from '@/theme/theme-provider';

/** OneHome wordmark: a warm gradient tile with a home glyph. */
export function BrandMark({ size = 56, onDark = false }: { size?: number; onDark?: boolean }) {
  const { colors } = useTheme();
  return (
    <View style={styles.row}>
      <View
        style={[
          styles.tile,
          {
            width: size,
            height: size,
            borderRadius: size * 0.27,
            borderCurve: 'continuous',
            backgroundColor: colors.primary,
            experimental_backgroundImage: 'linear-gradient(160deg, #FFB067 0%, #E8613C 70%)',
            boxShadow: '0 6px 16px rgba(232,97,60,0.35)',
          },
        ]}>
        <Icon name="home" size={size * 0.5} color="#FFFFFF" />
      </View>
      <Text variant="title" tone={onDark ? 'onHero' : 'text'} style={{ fontSize: size * 0.48, lineHeight: size * 0.6 }}>
        OneHome
      </Text>
    </View>
  );
}

/** Title + subtitle used at the top of auth and onboarding screens. */
export function ScreenTitle({ title, subtitle, step }: { title: string; subtitle?: string; step?: string }) {
  return (
    <View style={{ gap: 8, marginBottom: 8 }}>
      {step ? (
        <Text variant="overline" tone="primary">
          {step}
        </Text>
      ) : null}
      <Text variant="display" accessibilityRole="header">
        {title}
      </Text>
      {subtitle ? <Text tone="textSecondary">{subtitle}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  tile: { alignItems: 'center', justifyContent: 'center' },
});
