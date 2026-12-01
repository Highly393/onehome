import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { AvatarStack, Icon, LiveDot, PressableScale, Text } from '@/components/ui';
import { useHousehold } from '@/features/household/household-provider';
import { formatTime } from '@/lib/dates';
import { useTheme } from '@/theme/theme-provider';

import type { EventWithMembers } from './api';
import { categoryMeta } from './api';
import type { Occurrence } from './recurrence';

export function EventItem({ occurrence, showDate }: { occurrence: Occurrence<EventWithMembers>; showDate?: boolean }) {
  const { colors, radius, spacing, scheme } = useTheme();
  const { membersById } = useHousehold();
  const { event, start, end } = occurrence;
  const meta = categoryMeta[event.category];
  const people = event.event_members.flatMap((m) => {
    const member = membersById.get(m.user_id);
    return member ? [{ id: m.user_id, name: member.profile?.display_name, color: member.profile?.avatar_color }] : [];
  });
  const now = new Date();
  const live = !event.all_day && start <= now && end > now;
  const when = event.all_day ? 'All day' : `${formatTime(start)} – ${formatTime(end)}`;
  const date = start.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });

  return (
    <PressableScale
      accessibilityLabel={`${event.title}, ${showDate ? date + ', ' : ''}${when}${live ? ', happening now' : ''}`}
      onPress={() => router.push({ pathname: '/event/[id]', params: { id: event.id, at: start.toISOString() } })}
      style={[
        styles.row,
        {
          backgroundColor: colors.surface,
          borderRadius: radius.md,
          borderCurve: 'continuous',
          padding: spacing.md,
          borderColor: colors.border,
          borderWidth: scheme === 'dark' ? StyleSheet.hairlineWidth : 0,
        },
      ]}>
      {/* Time column, like Calendar.app's day view. */}
      <View style={styles.time}>
        {showDate ? (
          <>
            <Text variant="caption" tone="primary" style={{ fontWeight: '600' }}>
              {start.toLocaleDateString(undefined, { weekday: 'short' }).toUpperCase()}
            </Text>
            <Text variant="heading" style={{ fontVariant: ['tabular-nums'] }}>
              {start.getDate()}
            </Text>
          </>
        ) : event.all_day ? (
          <Text variant="caption" tone="textSecondary" style={{ fontWeight: '600' }}>
            all-day
          </Text>
        ) : (
          <>
            <Text variant="caption" style={{ fontWeight: '600', fontVariant: ['tabular-nums'] }}>
              {formatTime(start)}
            </Text>
            <Text variant="caption" tone="textMuted" style={{ fontVariant: ['tabular-nums'] }}>
              {formatTime(end)}
            </Text>
          </>
        )}
      </View>
      <View style={[styles.bar, { backgroundColor: meta.color }]} />
      <View style={{ flex: 1, gap: 2 }}>
        <View style={styles.meta}>
          {live ? <LiveDot color={meta.color} size={7} /> : null}
          <Text variant="bodyStrong" numberOfLines={1} style={{ flexShrink: 1 }}>
            {event.title}
          </Text>
        </View>
        <View style={styles.meta}>
          <Text variant="caption" tone="textSecondary" numberOfLines={1} style={{ flexShrink: 1 }}>
            {live ? 'Now' : showDate ? when : meta.label}
            {event.location ? ` · ${event.location}` : ''}
          </Text>
          {event.recurrence !== 'none' ? <Icon name="repeat" size={12} color={colors.textMuted} /> : null}
        </View>
      </View>
      {people.length ? <AvatarStack people={people} size={24} max={3} ringColor={colors.surface} /> : null}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  time: { width: 58, alignItems: 'flex-start', gap: 1 },
  bar: { width: 3.5, alignSelf: 'stretch', borderRadius: 2 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 6 },
});
