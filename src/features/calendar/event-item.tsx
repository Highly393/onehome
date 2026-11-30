import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { AvatarStack, Icon, Text } from '@/components/ui';
import { useHousehold } from '@/features/household/household-provider';
import { formatTime } from '@/lib/dates';
import { useTheme } from '@/theme/theme-provider';

import type { EventWithMembers } from './api';
import { categoryMeta } from './api';
import type { Occurrence } from './recurrence';

export function EventItem({ occurrence, showDate }: { occurrence: Occurrence<EventWithMembers>; showDate?: boolean }) {
  const { colors, radius, spacing } = useTheme();
  const { membersById } = useHousehold();
  const { event, start, end } = occurrence;
  const meta = categoryMeta[event.category];
  const people = event.event_members.flatMap((m) => {
    const member = membersById.get(m.user_id);
    return member ? [{ id: m.user_id, name: member.profile?.display_name, color: member.profile?.avatar_color }] : [];
  });
  const when = event.all_day ? 'All day' : `${formatTime(start)} – ${formatTime(end)}`;
  const date = start.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${event.title}, ${showDate ? date + ', ' : ''}${when}`}
      onPress={() => router.push({ pathname: '/event/[id]', params: { id: event.id, at: start.toISOString() } })}
      style={({ pressed }) => [
        styles.row,
        { backgroundColor: colors.surface, borderRadius: radius.md, padding: spacing.md, opacity: pressed ? 0.75 : 1, borderColor: colors.border },
      ]}>
      <View style={[styles.bar, { backgroundColor: meta.color }]} />
      <View style={{ flex: 1, gap: 3 }}>
        <Text variant="bodyStrong" numberOfLines={1}>
          {event.title}
        </Text>
        <View style={styles.meta}>
          <Icon name="time-outline" size={13} color={colors.textMuted} />
          <Text variant="caption" tone="textSecondary">
            {showDate ? `${date} · ` : ''}
            {when}
          </Text>
          {event.recurrence !== 'none' ? <Icon name="repeat" size={13} color={colors.textMuted} /> : null}
        </View>
        {event.location ? (
          <View style={styles.meta}>
            <Icon name="location-outline" size={13} color={colors.textMuted} />
            <Text variant="caption" tone="textSecondary" numberOfLines={1}>
              {event.location}
            </Text>
          </View>
        ) : null}
      </View>
      {people.length ? <AvatarStack people={people} size={24} max={3} ringColor={colors.surface} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: StyleSheet.hairlineWidth },
  bar: { width: 4, alignSelf: 'stretch', borderRadius: 2 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 5 },
});
