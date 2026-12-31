import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated';

import { HeroButton, HeroPill, TabScreen } from '@/components/tab-screen';
import { EmptyState, ErrorState, Icon, PressableScale, Segmented, SkeletonList, Text } from '@/components/ui';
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
import { pastel, pastelInk } from '@/theme/tokens';
import { haptics } from '@/lib/haptics';

type View_ = 'month' | 'week' | 'agenda';
const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

export default function CalendarScreen() {
  const { colors, spacing, radius, scheme } = useTheme();
  const reduced = useReducedMotion();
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
      // Ending at midnight doesn't reach into the next day.
      const end = o.end > o.start ? new Date(o.end.getTime() - 1) : o.end;
      const last = end > to ? to : end;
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
        : isSameDay(cursor, new Date())
          ? 'Next 30 days'
          : `30 days from ${cursor.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`;

  const selectedEvents = byDay.get(dayKey(selected)) ?? [];
  const newEvent = () => {
    const start = new Date(selected);
    const now = new Date();
    start.setHours(isSameDay(selected, now) ? Math.min(now.getHours() + 1, 23) : 9, 0, 0, 0);
    router.push({ pathname: '/event/edit', params: { start: start.toISOString() } });
  };

  return (
    <TabScreen
      sock="calendar"
      onRefresh={() => events.refetch()}
      refreshing={events.isRefetching}
      hero={{
        word: 'Calendar',
        color: pastel.lilac,
        icon: 'calendar',
        sub: new Date().toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }),
        actions: (
          <>
            <HeroPill label="Today" onPress={goToday} color={pastelInk.lilac} />
            {can.createEvent(household.role) ? <HeroButton icon="scan" label="Snap a document" onPress={() => router.push('/scan')} testID="calendar-scan" color={pastelInk.lilac} /> : null}
            {can.createEvent(household.role) ? <HeroButton icon="add" label="New event" onPress={newEvent} testID="calendar-add" color={pastelInk.lilac} /> : null}
          </>
        ),
      }}>
      <Segmented
        value={mode}
        onChange={(m) => {
          // The new view shows the day that is selected, not where the old one was.
          setMode(m);
          setCursor(selected);
        }}
        options={[
          { value: 'month', label: 'Month' },
          { value: 'week', label: 'Week' },
          { value: 'agenda', label: 'Agenda' },
        ]}
      />
      <View style={styles.nav}>
        <Text variant="title" accessibilityRole="header" style={{ flex: 1 }}>
          {title}
        </Text>
        <PressableScale accessibilityLabel="Previous" onPress={() => shift(-1)} hitSlop={10} haptic style={[styles.navBtn, { backgroundColor: colors.surfaceAlt }]}>
          <Icon name="chevron-back" size={18} color={colors.primary} />
        </PressableScale>
        <PressableScale accessibilityLabel="Next" onPress={() => shift(1)} hitSlop={10} haptic style={[styles.navBtn, { backgroundColor: colors.surfaceAlt }]}>
          <Icon name="chevron-forward" size={18} color={colors.primary} />
        </PressableScale>
      </View>

      {events.error ? <ErrorState message={toUserMessage(events.error)} onRetry={() => events.refetch()} /> : null}

      {mode === 'month' ? (
        <Animated.View
          key={dayKey(startOfMonth(cursor))}
          entering={reduced ? undefined : FadeIn.duration(220)}
          style={{ backgroundColor: colors.surface, borderRadius: radius.lg, borderCurve: 'continuous', padding: spacing.sm, borderColor: colors.border, borderWidth: scheme === 'dark' ? StyleSheet.hairlineWidth : 0 }}>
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
                      onPress={() => {
                        if (!isSel) haptics.select();
                        setSelected(d);
                      }}
                      style={[styles.cell, styles.day]}>
                      {/* Like Calendar.app: today is the accent, the selected day is a filled circle. */}
                      <View
                        style={[
                          styles.dayCircle,
                          { backgroundColor: isSel ? (isToday ? colors.primary : colors.text) : 'transparent' },
                        ]}>
                        <Text
                          style={{
                            fontSize: 17,
                            fontWeight: isSel || isToday ? '600' : '400',
                            fontVariant: ['tabular-nums'],
                            color: isSel ? colors.background : isToday ? colors.primary : colors.text,
                            opacity: inMonth ? 1 : 0.3,
                          }}>
                          {d.getDate()}
                        </Text>
                      </View>
                      <View style={styles.dots}>
                        {dayEvents.slice(0, 3).map((o) => (
                          <View key={o.key} style={[styles.dot, { backgroundColor: categoryMeta[o.event.category].color, opacity: inMonth ? 1 : 0.4 }]} />
                        ))}
                      </View>
                    </Pressable>
                  );
                })}
            </View>
          ))}
        </Animated.View>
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
                style={[styles.cell, styles.weekDay, { borderRadius: radius.md, borderCurve: 'continuous', backgroundColor: isSel ? colors.primary : colors.surface, borderColor: colors.border }]}>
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
          <EmptyState icon="calendar-clear-outline" scene="calendar" title="A clear month ahead" message="Nothing on the calendar in these 30 days." actionLabel={can.createEvent(household.role) ? 'Add event' : undefined} onAction={newEvent} />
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
    </TabScreen>
  );
}


const styles = StyleSheet.create({
  nav: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  navBtn: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  dayCircle: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  week: { flexDirection: 'row', gap: 4 },
  cell: { flex: 1 },
  day: { alignItems: 'center', paddingVertical: 2, gap: 2, minHeight: 48 },
  weekDay: { alignItems: 'center', paddingVertical: 10, gap: 4, borderWidth: StyleSheet.hairlineWidth },
  dots: { flexDirection: 'row', gap: 2, height: 5 },
  dot: { width: 5, height: 5, borderRadius: 3 },
});
