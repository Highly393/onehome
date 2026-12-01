import { Stack } from 'expo-router';
import { Share, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';

import { HeaderButton } from '@/components/tab-screen';
import { Avatar, Card, Icon, Screen, SkeletonList, Text } from '@/components/ui';
import { digestText } from '@/features/digest/digest';
import { useDigest } from '@/features/digest/use-digest';
import { useCurrentHousehold } from '@/features/household/household-provider';
import { formatTime, isSameDay } from '@/lib/dates';
import { useTheme } from '@/theme/theme-provider';

const ICON_COLORS = {
  calendar: '#FF3B30',
  'checkmark-circle': '#007AFF',
  'alert-circle': '#FF9500',
  restaurant: '#34C759',
  cart: '#30B0C7',
  megaphone: '#AF52DE',
  gift: '#FF2D55',
  leaf: '#34C759',
} as const;

/** Today in brief, then who's doing what. */
export default function DigestScreen() {
  const { colors, spacing } = useTheme();
  const reduced = useReducedMotion();
  const household = useCurrentHousehold();
  const { digest, now, events, openTasks, ready, refetch, refreshing } = useDigest();

  const today = (d: Date | null) => !!d && isSameDay(d, now);
  const people = household.members.map((m) => {
    const first = m.profile?.display_name.split(' ')[0] ?? 'Someone';
    return {
      id: m.user_id,
      name: m.profile?.display_name ?? 'Someone',
      color: m.profile?.avatar_color,
      tasks: openTasks.filter((t) => t.assignee === first && (today(t.dueAt) || (t.dueAt && t.dueAt < now))),
      plans: events.filter((e) => e.people.includes(first) && isSameDay(e.start, now)),
    };
  });

  return (
    <Screen onRefresh={() => refetch()} refreshing={refreshing}>
      <Stack.Screen
        options={{
          title: 'Today in brief',
          headerRight: () => (
            <HeaderButton icon="share-outline" label="Share the digest" onPress={() => Share.share({ message: digestText(digest, household.name) }).catch(() => undefined)} />
          ),
        }}
      />
      {!ready ? (
        <SkeletonList rows={4} />
      ) : (
        <>
          <View style={{ gap: 4 }}>
            <Text variant="overline" tone="primary">
              {now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}
            </Text>
            <Text variant="title" accessibilityRole="header" style={{ fontSize: 26, lineHeight: 32 }}>
              {digest.headline}
            </Text>
          </View>

          <Card style={{ gap: spacing.md }}>
            {digest.lines.map((l, i) => (
              <Animated.View key={l.text} entering={reduced ? undefined : FadeInDown.delay(i * 40).duration(260)} style={styles.line}>
                <View style={[styles.tile, { backgroundColor: ICON_COLORS[l.icon] }]}>
                  <Icon name={l.icon} size={15} color="#FFFFFF" />
                </View>
                <Text style={{ flex: 1, lineHeight: 22 }}>{l.text}</Text>
              </Animated.View>
            ))}
          </Card>

          <Text variant="title" style={{ fontSize: 20, marginTop: spacing.sm }}>
            Who’s doing what
          </Text>
          {people.map((p) => (
            <Card key={p.id} style={{ gap: spacing.sm }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Avatar name={p.name} color={p.color} size={32} />
                <Text variant="heading" style={{ flex: 1 }}>
                  {p.name}
                </Text>
                {!p.tasks.length && !p.plans.length ? (
                  <Text variant="caption" tone="textMuted">
                    Free today
                  </Text>
                ) : null}
              </View>
              {p.plans.map((e) => (
                <View key={`${e.title}${e.start.getTime()}`} style={styles.item}>
                  <Icon name="calendar-outline" size={14} color={colors.textMuted} />
                  <Text variant="caption" style={{ flex: 1, fontSize: 14 }}>
                    {e.title}
                  </Text>
                  <Text variant="caption" tone="textSecondary">
                    {e.allDay ? 'All day' : formatTime(e.start)}
                  </Text>
                </View>
              ))}
              {p.tasks.map((t) => (
                <View key={t.title} style={styles.item}>
                  <Icon name="ellipse-outline" size={14} color={t.dueAt && t.dueAt < now && !today(t.dueAt) ? colors.danger : colors.textMuted} />
                  <Text variant="caption" style={{ flex: 1, fontSize: 14 }}>
                    {t.title}
                  </Text>
                  {t.dueAt ? (
                    <Text variant="caption" style={{ color: today(t.dueAt) ? colors.textSecondary : colors.danger }}>
                      {today(t.dueAt) ? formatTime(t.dueAt) : 'Overdue'}
                    </Text>
                  ) : null}
                </View>
              ))}
            </Card>
          ))}
          <Text variant="caption" tone="textMuted" align="center">
            Put together on your phone from your family’s own plans.
          </Text>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  tile: { width: 26, height: 26, borderRadius: 7, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
  item: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 42 },
});
