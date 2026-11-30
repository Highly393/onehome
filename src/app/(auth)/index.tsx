import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BrandMark } from '@/components/brand';
import { Button, Icon, Text, type IconName } from '@/components/ui';
import { useTheme } from '@/theme/theme-provider';

const PILLARS: { icon: IconName; title: string; body: string }[] = [
  { icon: 'calendar-outline', title: 'One shared calendar', body: 'Appointments, birthdays and school runs in one place.' },
  { icon: 'checkmark-done-outline', title: 'Clear responsibilities', body: 'Everyone knows what’s theirs, and when it’s due.' },
  { icon: 'cart-outline', title: 'Lists that stay in sync', body: 'Tick off groceries and the whole family sees it.' },
  { icon: 'lock-closed-outline', title: 'Private by design', body: 'Only your household can see your household.' },
];

export default function Welcome() {
  const { colors, spacing, radius } = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.flex, { backgroundColor: colors.hero }]}>
      <View style={[styles.flex, { paddingTop: insets.top + spacing.xxxl, paddingHorizontal: spacing.xxl, gap: spacing.xxl }]}>
        <Animated.View entering={FadeInDown.duration(500)}>
          <BrandMark onDark />
        </Animated.View>
        <Animated.View entering={FadeInDown.delay(80).duration(500)} style={{ gap: spacing.sm }}>
          <Text variant="display" tone="onHero" style={{ fontSize: 34, lineHeight: 40 }}>
            One family.{'\n'}One connected space.
          </Text>
          <Text tone="onHeroMuted">Plan, share and stay on top of home life together.</Text>
        </Animated.View>
        <View style={{ gap: spacing.lg, marginTop: spacing.sm }}>
          {PILLARS.map((p, i) => (
            <Animated.View key={p.title} entering={FadeInDown.delay(160 + i * 70).duration(450)} style={styles.pillar}>
              <View style={[styles.pillarIcon, { borderRadius: radius.md, backgroundColor: 'rgba(16,185,129,0.16)' }]}>
                <Icon name={p.icon} size={20} color={colors.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text variant="bodyStrong" tone="onHero">
                  {p.title}
                </Text>
                <Text variant="caption" tone="onHeroMuted">
                  {p.body}
                </Text>
              </View>
            </Animated.View>
          ))}
        </View>
      </View>
      <View style={{ padding: spacing.xxl, paddingBottom: insets.bottom + spacing.xl, gap: spacing.md }}>
        <Button label="Create an account" onPress={() => router.push('/sign-up')} testID="welcome-sign-up" />
        <Button
          label="I already have an account"
          variant="ghost"
          onPress={() => router.push('/sign-in')}
          testID="welcome-sign-in"
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pillar: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  pillarIcon: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center' },
});
