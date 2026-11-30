import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { RoundAction, TabHeader } from '@/components/tab-header';
import { EmptyState, ErrorState, Icon, Screen, Segmented, SkeletonList, Text } from '@/components/ui';
import { categoryMeta, useEvents, type EventWithMembers } from '@/features/calendar/api';
import { EventItem } from '@/features/calendar/event-item';
import { expandOccurrences, type Occurrence } from '@/features/calendar/recurrence';
import { useCurrentHousehold } from '@/features/household/household-provider';
import { can } from '@/features/household/permissions';
import {
  addDays,
  addMonths,
  dayKey,
  endOfDay,
  isSameDay,
  monthGrid,
  relativeDay,
  startOfDay,
  startOfMonth,
  startOfWeek,
} from '@/lib/dates';
import { toUserMessage } from '@/lib/errors';
import { useTheme } from '@/theme/theme-provider';

type View_ = 'month' | 'week' | 'agenda';
const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

export default function CalendarScreen() {
  const { colors, spacing, radius } = useTheme();
  const household = useCurrentHousehold();
  const [mode, setMode] = useState<View_>('month');
  const [cursor, setCursor] = useState(() => startOfDay(new Date()));
  const [selected, setSelected] = useState(() => startOfDay(new Date()));

  const [from, to] = useMemo((): [Date, Date] => {
    if (mode === 'month') {
      const grid = monthGrid(cursor);
      return [grid[0]!, endOfDay(grid[41]!)];
    }
    if (mode === 'week') {
      const s = startOfWeek(cursor);
      return [s, endOfDay(addDays(s, 6))];
    }
    return [startOfDay(cursor), endOfDay(addDays(cursor, 30))];
  }, [mode, cursor]);

  const events = useEvents(household.id, from, to);
  const occurrences = useMemo(() => (events.data ? expandOccurrences(events.data, from, to) : []), [events.data, from, to]);

  const byDay = useMemo(() => {
    const map = new Map<string, Occurrence<EventWithMembers>[]>();
    for (const o of occurrences) {
      // Multi-day events appear on every day they cover.
      let d = startOfDay(o.start < from ? from : o.start);
      const last = o.end > to ? to : o.end;
      while (d <= last) {
        const k = dayKey(d);
        map.set(k, [...(map.get(k) ?? []), o]);
        d = addDays(d, 1);
      }
    }
    return map;
  }, [occurrences, from, to]);

  const shift = (dir: 1 | -1) => {
    const next = mode === 'month' ? addMonths(startOfMonth(cursor), dir) : addDays(cursor, mode === 'week' ? 7 * dir : 30 * dir);
    setCursor(next);
    setSelected(mode === 'month' ? (isSameDay(startOfMonth(next), startOfMonth(new Date())) ? startOfDay(new Date()) : next) : next);
  };
  const goToday = () => {
    const t = startOfDay(new Date());
    setCursor(t);
    setSelected(t);
  };

  const title =
    mode === 'month'
      ? cursor.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
      : mode === 'week'
        ? `Week of ${startOfWeek(cursor).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`
        : 'Next 30 days';

  const selectedEvents = byDay.get(dayKey(selected)) ?? [];
  const newEvent = () => {
    const start = new Date(selected);
    const now = new Date();
    start.setHours(isSameDay(selected, now) ? now.getHours() + 1 : 9, 0, 0, 0);
    router.push({ pathname: '/event/edit', params: { start: start.toISOString() } });
  };

  return (
    <Screen edgeTop onRefresh={() => events.refetch()} refreshing={events.isRefetching}>
      <TabHeader
        title="Calendar"
        subtitle={household.name}
        action={can.createEvent(household.role) ? <RoundAction icon="add" label="New event" onPress={newEvent} testID="calendar-add" /> : undefined}
      />
      <Segmented
        value={mode}
        onChange={setMode}
        options={[
          { value: 'month', label: 'Month' },
          { value: 'week', label: 'Week' },
          { value: 'agenda', label: 'Agenda' },
        ]}
      />
      <View style={styles.nav}>
        <Pressable accessibilityRole="button" accessibilityLabel="Previous" onPress={() => shift(-1)} hitSlop={10}>
          <Icon name="chevron-back" size={22} color={colors.text} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Go to today" onPress={goToday}>
          <Text variant="heading">{title}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Next" onPress={() => shift(1)} hitSlop={10}>
          <Icon name="chevron-forward" size={22} color={colors.text} />
        </Pressable>
      </View>

      {events.error ? <ErrorState message={toUserMessage(events.error)} onRetry={() => events.refetch()} /> : null}

      {mode === 'month' ? (
        <View style={{ backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.sm, borderColor: colors.border, borderWidth: StyleSheet.hairlineWidth }}>
          <View style={styles.week}>
            {WEEKDAYS.map((d, i) => (
              <Text key={i} variant="caption" tone="textMuted" align="center" style={styles.cell}>
                {d}
              </Text>
            ))}
          </View>
          {Array.from({ length: 6 }, (_, w) => (
            <View key={w} style={styles.week}>
              {monthGrid(cursor)
                .slice(w * 7, w * 7 + 7)
                .map((d) => {
                  const inMonth = d.getMonth() === cursor.getMonth();
                  const isSel = isSameDay(d, selected);
                  const isToday = isSameDay(d, new Date());
                  const dayEvents = byDay.get(dayKey(d)) ?? [];
                  return (
                    <Pressable
                      key={dayKey(d)}
                      accessibilityRole="button"
                      accessibilityLabel={`${d.toDateString()}, ${dayEvents.length} events`}
                      accessibilityState={{ selected: isSel }}
                      onPress={() => setSelected(d)}
                      style={[styles.cell, styles.day, { borderRadius: radius.sm, backgroundColor: isSel ? colors.primary : 'transparent' }]}>
                      <Text
                        variant="bodyStrong"
                        style={{
                          color: isSel ? colors.onPrimary : isToday ? colors.primary : inMonth ? colors.text : colors.textMuted,
                          opacity: inMonth ? 1 : 0.5,
                        }}>
                        {d.getDate()}
                      </Text>
                      <View style={styles.dots}>
                        {dayEvents.slice(0, 3).map((o) => (
                          <View key={o.key} style={[styles.dot, { backgroundColor: isSel ? colors.onPrimary : categoryMeta[o.event.category].color }]} />
                        ))}
                      </View>
                    </Pressable>
                  );
                })}
            </View>
          ))}
        </View>
      ) : null}

      {mode === 'week' ? (
        <View style={styles.week}>
          {Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(cursor), i)).map((d) => {
            const isSel = isSameDay(d, selected);
            const count = (byDay.get(dayKey(d)) ?? []).length;
            return (
              <Pressable
                key={dayKey(d)}
                accessibilityRole="button"
                accessibilityState={{ selected: isSel }}
                accessibilityLabel={`${d.toDateString()}, ${count} events`}
                onPress={() => setSelected(d)}
                style={[styles.cell, styles.weekDay, { borderRadius: radius.md, backgroundColor: isSel ? colors.primary : colors.surface, borderColor: colors.border }]}>
                <Text variant="caption" style={{ color: isSel ? colors.onPrimary : colors.textMuted }}>
                  {d.toLocaleDateString(undefined, { weekday: 'narrow' })}
                </Text>
                <Text variant="heading" style={{ color: isSel ? colors.onPrimary : colors.text }}>
                  {d.getDate()}
                </Text>
                <View style={[styles.dot, { backgroundColor: count ? (isSel ? colors.onPrimary : colors.primary) : 'transparent' }]} />
              </Pressable>
            );
          })}
        </View>
      ) : null}

      {events.isPending ? (
        <SkeletonList rows={3} />
      ) : mode === 'agenda' ? (
        occurrences.length ? (
          <View style={{ gap: spacing.lg }}>
            {[...byDay.entries()].map(([k, list]) => (
              <View key={k} style={{ gap: spacing.sm }}>
                <Text variant="overline" tone="textMuted">
                  {relativeDay(new Date(`${k}T00:00:00`))}
                </Text>
                {list.map((o) => (
                  <EventItem key={o.key} occurrence={o} />
                ))}
              </View>
            ))}
          </View>
        ) : (
          <EmptyState icon="calendar-clear-outline" title="A clear month ahead" message="Nothing on the calendar for the next 30 days." actionLabel={can.createEvent(household.role) ? 'Add event' : undefined} onAction={newEvent} />
        )
      ) : (
        <View style={{ gap: spacing.sm }}>
          <Text variant="overline" tone="textMuted">
            {relativeDay(selected)}
          </Text>
          {selectedEvents.length ? (
            selectedEvents.map((o) => <EventItem key={o.key} occurrence={o} />)
          ) : (
            <EmptyState
              icon="sunny-outline"
              title="Nothing planned"
              message={can.createEvent(household.role) ? 'Tap + to add something to this day.' : 'This day is free.'}
            />
          )}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  nav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  week: { flexDirection: 'row', gap: 4 },
  cell: { flex: 1 },
  day: { alignItems: 'center', paddingVertical: 6, gap: 3, minHeight: 46 },
  weekDay: { alignItems: 'center', paddingVertical: 10, gap: 4, borderWidth: StyleSheet.hairlineWidth },
  dots: { flexDirection: 'row', gap: 2, height: 5 },
  dot: { width: 5, height: 5, borderRadius: 3 },
});
