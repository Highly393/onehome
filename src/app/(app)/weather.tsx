import { Stack } from 'expo-router';
import { Linking, ScrollView, View } from 'react-native';

import { Button, Card, Divider, Icon, ListRow, Screen, SkeletonList, Text } from '@/components/ui';
import { useCurrentHousehold } from '@/features/household/household-provider';
import { useLocalWeather, useWeather } from '@/features/weather/api';
import { describeWeather, familyHints } from '@/features/weather/weather';
import { dayKey } from '@/lib/dates';
import { useTheme } from '@/theme/theme-provider';

// By the date itself: a forecast saved yesterday must not call that day "Today".
const dayName = (iso: string) => (iso === dayKey(new Date()) ? 'Today' : new Date(`${iso}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short' }));
const hourName = (iso: string) =>
  Math.abs(Date.now() - new Date(iso).getTime()) < 3_600_000 ? 'Now' : new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric' });

/** The day's weather with notes that matter to a family. */
export default function WeatherScreen() {
  const { colors, spacing } = useTheme();
  const household = useCurrentHousehold();
  const q = useWeather(household.timezone);
  const local = useLocalWeather();
  const data = q.data;

  if (!data) {
    return (
      <Screen onRefresh={() => q.refetch()} refreshing={q.isRefetching}>
        <Stack.Screen options={{ title: 'Weather' }} />
        {q.isPending ? (
          <SkeletonList rows={3} />
        ) : (
          <Card style={{ gap: spacing.sm }}>
            <Text variant="heading">Weather isn’t available</Text>
            <Text tone="textSecondary">{q.error ? 'Check your connection and pull to refresh.' : 'Allow location so OneHome knows where you are.'}</Text>
            {q.error ? (
              <Button label="Try again" variant="secondary" onPress={() => q.refetch()} />
            ) : (
              <Button label="Use my location" onPress={() => local.mutate()} loading={local.isPending} />
            )}
          </Card>
        )}
      </Screen>
    );
  }

  const { weather: w, place, fromDevice } = data;
  const now = describeWeather(w.code, w.isDay);
  const today = w.days[0];
  const lo = Math.min(...w.days.map((d) => d.min));
  const hi = Math.max(...w.days.map((d) => d.max));

  return (
    <Screen onRefresh={() => q.refetch()} refreshing={q.isRefetching}>
      <Stack.Screen options={{ title: 'Weather' }} />
      <View style={{ alignItems: 'center', gap: 2, paddingVertical: spacing.md }}>
        <Text variant="bodyStrong" style={{ fontSize: 22 }}>
          {place}
        </Text>
        <Text style={{ fontSize: 76, lineHeight: 84, fontWeight: '200', fontVariant: ['tabular-nums'] }}>{w.temp}°</Text>
        <Text tone="textSecondary" style={{ fontSize: 17 }}>
          {now.label}
        </Text>
        {today ? (
          <Text variant="bodyStrong">
            H:{today.max}°  L:{today.min}°
          </Text>
        ) : null}
      </View>

      <Card style={{ gap: spacing.sm }}>
        <Text variant="overline" tone="primary">
          For the family today
        </Text>
        {familyHints(w).map((h) => (
          <View key={h} style={{ flexDirection: 'row', gap: 8 }}>
            <Text tone="primary">•</Text>
            <Text style={{ flex: 1 }}>{h}</Text>
          </View>
        ))}
      </Card>

      <Card style={{ paddingHorizontal: 0 }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: spacing.lg, gap: 22 }}>
          {w.hours.map((h, i) => (
            <View key={h.time} style={{ alignItems: 'center', gap: 8 }}>
              <Text variant="caption" tone="textSecondary" style={{ fontWeight: i === 0 ? '700' : '500' }}>
                {hourName(h.time)}
              </Text>
              <Icon name={describeWeather(h.code).icon} size={22} color={colors.text} />
              {h.rain >= 30 ? (
                <Text variant="caption" style={{ color: '#32ADE6', fontWeight: '600', marginTop: -6 }}>
                  {h.rain}%
                </Text>
              ) : null}
              <Text variant="bodyStrong">{h.temp}°</Text>
            </View>
          ))}
        </ScrollView>
      </Card>

      <Card style={{ paddingVertical: 4 }}>
        {w.days.map((d, i) => {
          const span = Math.max(1, hi - lo);
          return (
            <View key={d.date}>
              {i > 0 ? <Divider /> : null}
              <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 11, gap: 10 }}>
                <Text variant="bodyStrong" style={{ width: 54 }}>
                  {dayName(d.date)}
                </Text>
                <View style={{ width: 34, alignItems: 'center' }}>
                  <Icon name={describeWeather(d.code).icon} size={20} color={colors.text} />
                  {d.rain >= 30 ? (
                    <Text variant="caption" style={{ color: '#32ADE6', fontSize: 11, fontWeight: '600' }}>
                      {d.rain}%
                    </Text>
                  ) : null}
                </View>
                <Text tone="textMuted" style={{ width: 34, textAlign: 'right', fontVariant: ['tabular-nums'] }}>
                  {d.min}°
                </Text>
                {/* Temperature range bar, like the Weather app. */}
                <View style={{ flex: 1, height: 5, borderRadius: 3, backgroundColor: colors.surfaceAlt }}>
                  <View
                    style={{
                      position: 'absolute',
                      left: `${((d.min - lo) / span) * 100}%`,
                      width: `${Math.max(8, ((d.max - d.min) / span) * 100)}%`,
                      height: 5,
                      borderRadius: 3,
                      backgroundColor: '#FFB340',
                      experimental_backgroundImage: 'linear-gradient(90deg, #5AC8FA, #FFCC00, #FF9500)',
                    }}
                  />
                </View>
                <Text variant="bodyStrong" style={{ width: 34, textAlign: 'right', fontVariant: ['tabular-nums'] }}>
                  {d.max}°
                </Text>
              </View>
            </View>
          );
        })}
      </Card>

      <Card style={{ paddingVertical: 0 }}>
        <ListRow icon="thermometer" title="Feels like" right={<Text tone="textSecondary">{w.feelsLike}°</Text>} />
        {w.humidity !== null ? <ListRow icon="water" title="Humidity" right={<Text tone="textSecondary">{w.humidity}%</Text>} /> : null}
        {today?.uv != null ? <ListRow icon="sunny" title="UV index today" right={<Text tone="textSecondary">{Math.round(today.uv)}</Text>} /> : null}
        {w.wind !== null ? <ListRow icon="flag" title="Wind" right={<Text tone="textSecondary">{Math.round(w.wind)} km/h</Text>} /> : null}
      </Card>

      {!fromDevice ? (
        <Card style={{ paddingVertical: 0 }}>
          <ListRow icon="locate" title="Use my location" subtitle={`Showing ${place}, from your household’s time zone`} onPress={() => local.mutate()} />
        </Card>
      ) : null}

      <Text variant="caption" tone="textMuted" style={{ textAlign: 'center' }} onPress={() => Linking.openURL('https://open-meteo.com/')}>
        Weather data by Open-Meteo.com. Only your rough area (about 1 km) is sent.
      </Text>
    </Screen>
  );
}
