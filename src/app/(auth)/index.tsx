import { router } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BrandMark } from '@/components/brand';
import { Button, Icon, Text, type IconName } from '@/components/ui';
import { SocialSignIn } from '@/features/auth/social-buttons';
import { useTheme } from '@/theme/theme-provider';

const PILLARS: { icon: IconName; title: string; body: string; tile: string }[] = [
  { icon: 'calendar', tile: '#FF3B30', title: 'One shared calendar', body: 'Appointments, birthdays and school runs in one place.' },
  { icon: 'checkmark-done', tile: '#007AFF', title: 'Clear responsibilities', body: 'Everyone knows what’s theirs, and when it’s due.' },
  { icon: 'cart', tile: '#34C759', title: 'Lists that stay in sync', body: 'Tick off groceries and the whole family sees it.' },
  { icon: 'lock-closed', tile: '#8E8E93', title: 'Private by design', body: 'Only your household can see your household.' },
];

export default function Welcome() {
  const { colors, spacing, radius } = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <ScrollView
      style={[styles.flex, { backgroundColor: colors.background }]}
      contentContainerStyle={{ flexGrow: 1 }}
      contentInsetAdjustmentBehavior="never"
      showsVerticalScrollIndicator={false}>
      <View style={{ paddingTop: insets.top + spacing.xxl, paddingHorizontal: spacing.xxl, gap: spacing.xxl }}>
        <Animated.View entering={FadeInDown.duration(500)}>
          <BrandMark />
        </Animated.View>
        <Animated.View entering={FadeInDown.delay(80).duration(500)} style={{ gap: spacing.sm }}>
          <Text variant="display" style={{ fontSize: 36, lineHeight: 42 }}>
            One family.{'\n'}One connected space.
          </Text>
          <Text tone="textSecondary" style={{ fontSize: 17, lineHeight: 23 }}>
            Plan, share and stay on top of home life together.
          </Text>
        </Animated.View>
        <View style={{ gap: spacing.lg, marginTop: spacing.sm }}>
          {PILLARS.map((p, i) => (
            <Animated.View key={p.title} entering={FadeInDown.delay(160 + i * 70).duration(450)} style={styles.pillar}>
              <View style={[styles.pillarIcon, { borderRadius: radius.md, borderCurve: 'continuous', backgroundColor: p.tile }]}>
                <Icon name={p.icon} size={21} color="#FFFFFF" />
              </View>
              <View style={{ flex: 1, gap: 1 }}>
                <Text variant="bodyStrong">{p.title}</Text>
                <Text variant="caption" tone="textSecondary" style={{ fontSize: 14, lineHeight: 19 }}>
                  {p.body}
                </Text>
              </View>
            </Animated.View>
          ))}
        </View>
      </View>
      <View style={{ flex: 1, minHeight: spacing.xxl }} />
      <View style={{ padding: spacing.xxl, paddingBottom: insets.bottom + spacing.xl, gap: spacing.md }}>
        <SocialSignIn />
        <Button label="Create an account" onPress={() => router.push('/sign-up')} testID="welcome-sign-up" />
        <Button
          label="I already have an account"
          variant="ghost"
          onPress={() => router.push('/sign-in')}
          testID="welcome-sign-in"
        />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pillar: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  pillarIcon: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center' },
});
