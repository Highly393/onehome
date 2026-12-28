import { Stack } from 'expo-router';
import { useState } from 'react';
import { Alert, Linking, Platform, View } from 'react-native';

import { Avatar, Card, Divider, Icon, ListRow, LiveDot, PressableScale, Screen, Segmented, SwitchRow, Text, useToast } from '@/components/ui';
import { useUserId } from '@/features/auth/auth-provider';
import { useCurrentHousehold } from '@/features/household/household-provider';
import { LocationPermissionDenied, useFamilyLocations, useLocationSharing } from '@/features/location/api';
import { distanceLabel, distanceM, freshness, seenLabel } from '@/features/location/format';
import { FamilyMapView, type MapPerson } from '@/features/location/family-map-view';
import { useWeather } from '@/features/weather/api';
import { cityForZone } from '@/features/weather/weather';
import { haptics } from '@/lib/haptics';
import { useTheme } from '@/theme/theme-provider';

/** Find My for the family: who's where, shared only by choice. */
export default function FamilyMapScreen() {
  const { colors, spacing } = useTheme();
  const toast = useToast();
  const household = useCurrentHousehold();
  const userId = useUserId();
  const locations = useFamilyLocations(household.id);
  const { share, stop } = useLocationSharing(household.id, userId);
  // Until somebody shares, the map opens on the same place the forecast is for.
  const home = useWeather(household.timezone).data?.coords ?? cityForZone(household.timezone);
  const [focus, setFocus] = useState<string | null>(null);

  const isHelper = household.role === 'helper';
  const rows = locations.data ?? [];
  const mine = rows.find((r) => r.user_id === userId);
  const people: MapPerson[] = rows.flatMap((r) => {
    const m = household.membersById.get(r.user_id);
    if (!m) return [];
    return [{ userId: r.user_id, name: m.profile?.display_name ?? 'Member', color: m.profile?.avatar_color, latitude: r.latitude, longitude: r.longitude, accuracy: r.accuracy_m, live: freshness(r.updated_at) === 'live' }];
  });
  const notSharing = household.members.filter((m) => !rows.some((r) => r.user_id === m.user_id));

  // Finding a position takes a few seconds: hold the switch where it was put and ignore more taps.
  const busy = share.isPending || stop.isPending;
  const sharing = share.isPending || (!!mine && !stop.isPending);
  const precise = share.isPending ? share.variables : mine?.precise;
  const status = share.isPending
    ? 'Finding your location…'
    : stop.isPending
      ? 'Turning off…'
      : mine
        ? `With ${household.name} · updated ${seenLabel(mine.updated_at).toLowerCase()}`
        : `Only ${household.name} can see it`;

  const turnOn = (precise: boolean) => {
    if (busy) return;
    share.mutate(precise, {
      onSuccess: () => {
        haptics.success();
        toast.show(precise ? 'Your family can see where you are' : 'Sharing your rough area');
      },
      onError: (e) => {
        if (e instanceof LocationPermissionDenied && Platform.OS !== 'web') {
          Alert.alert('Location is off', e.message, [
            { text: 'Not now', style: 'cancel' },
            { text: 'Open Settings', onPress: () => Linking.openSettings() },
          ]);
        } else toast.error(e);
      },
    });
  };

  const turnOff = () => !busy && stop.mutate(undefined, { onSuccess: () => toast.show('Stopped sharing. Your location was deleted.'), onError: (e) => toast.error(e) });

  const directions = (p: MapPerson) => {
    const ll = `${p.latitude},${p.longitude}`;
    const url = Platform.OS === 'ios' ? `maps://?daddr=${ll}` : `geo:0,0?q=${ll}(${encodeURIComponent(p.name)})`;
    Linking.openURL(url).catch(() => Linking.openURL(`https://maps.google.com/?daddr=${ll}`));
  };

  return (
    <Screen onRefresh={() => locations.refetch()} refreshing={locations.isRefetching}>
      <Stack.Screen options={{ title: 'Family map' }} />

      {!isHelper ? <FamilyMapView people={people} focus={focus} onSelect={setFocus} home={home} height={320} /> : null}

      <Card style={{ paddingVertical: 0 }}>
        <SwitchRow
          title="Share my location"
          subtitle={status}
          value={sharing}
          disabled={busy}
          onChange={(v) => (v ? turnOn(true) : turnOff())}
        />
        {mine ? (
          <View style={{ paddingBottom: spacing.md, gap: spacing.sm }}>
            <Segmented
              options={[
                { value: 'exact', label: 'Exact' },
                { value: 'approx', label: 'Approximate' },
              ]}
              value={precise ? 'exact' : 'approx'}
              onChange={(v) => turnOn(v === 'exact')}
            />
            <Text variant="caption" tone="textMuted">
              {precise ? 'Your family sees your position on the map.' : 'Your family sees only your area, within about 1 km.'}
            </Text>
          </View>
        ) : null}
      </Card>

      {isHelper ? (
        <Text variant="caption" tone="textSecondary">
          Helpers can share their own location with the family, but can’t see the family map.
        </Text>
      ) : (
        <>
          <Text variant="title" style={{ fontSize: 20 }}>
            People
          </Text>
          {people.length === 0 ? (
            <Card>
              <Text tone="textSecondary">Nobody is sharing yet. Turn on sharing above, and ask your family to do the same from the menu, under Family map.</Text>
            </Card>
          ) : (
            <Card style={{ paddingVertical: 0 }}>
              {people.map((p, i) => {
                const row = rows.find((r) => r.user_id === p.userId)!;
                const me = p.userId === userId;
                const away = mine && !me ? distanceLabel(distanceM(mine, row)) : null;
                return (
                  <View key={p.userId}>
                    {i > 0 ? <Divider inset={56} /> : null}
                    <PressableScale
                      scaleTo={0.98}
                      haptic
                      onPress={() => setFocus(p.userId)}
                      accessibilityLabel={`${p.name}, ${row.place ?? 'location shared'}, ${seenLabel(row.updated_at)}`}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 }}>
                        <View>
                          <Avatar name={p.name} color={p.color} size={42} />
                          {p.live ? (
                            <View style={{ position: 'absolute', right: -2, bottom: -2 }}>
                              <LiveDot color="#34C759" />
                            </View>
                          ) : null}
                        </View>
                        <View style={{ flex: 1, gap: 2 }}>
                          <Text variant="bodyStrong">{me ? `${p.name} (you)` : p.name}</Text>
                          <Text variant="caption" tone="textSecondary" numberOfLines={1}>
                            {[row.place ?? (row.precise ? 'Shared location' : 'Approximate area'), seenLabel(row.updated_at)].join(' · ')}
                          </Text>
                        </View>
                        {away ? (
                          <Text variant="caption" tone="textMuted">
                            {away}
                          </Text>
                        ) : null}
                        {!me ? (
                          <PressableScale onPress={() => directions(p)} accessibilityLabel={`Directions to ${p.name}`} hitSlop={8}>
                            <View style={{ width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primarySoft }}>
                              <Icon name="navigate" size={16} color={colors.primary} />
                            </View>
                          </PressableScale>
                        ) : null}
                      </View>
                    </PressableScale>
                  </View>
                );
              })}
            </Card>
          )}
          {notSharing.length ? (
            <Card style={{ paddingVertical: 0 }}>
              <ListRow
                icon="eye-off"
                title={`${notSharing.length} not sharing`}
                subtitle={notSharing.map((m) => m.profile?.display_name.split(' ')[0] ?? 'Member').join(', ')}
              />
            </Card>
          ) : null}
        </>
      )}

      <Text variant="caption" tone="textMuted" style={{ textAlign: 'center' }}>
        Locations update while OneHome is open. No history is kept, and turning sharing off deletes your location straight away.
      </Text>
    </Screen>
  );
}
