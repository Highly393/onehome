import Constants from 'expo-constants';
import { useEffect, useRef } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import MapView, { Circle, Marker } from 'react-native-maps';

import { Icon, Text, initials } from '@/components/ui';
import { useTheme } from '@/theme/theme-provider';

import { regionFor } from './format';

export interface MapPerson {
  userId: string;
  name: string;
  color?: string | null;
  latitude: number;
  longitude: number;
  accuracy: number | null;
  live: boolean;
}

// Google Maps closes the whole app on Android when it has no key, so without
// one the people list below the map is all that's shown.
const canDrawMap = Platform.OS !== 'android' || !!Constants.expoConfig?.android?.config?.googleMaps?.apiKey;

/** Apple Maps on iPhone (Google Maps on Android) with a pin per person. */
export function FamilyMapView({ people, focus, onSelect, home, height }: { people: MapPerson[]; focus: string | null; onSelect: (id: string) => void; home?: { latitude: number; longitude: number } | null; height: number }) {
  const { colors, scheme } = useTheme();
  const map = useRef<MapView>(null);
  const lat = home?.latitude ?? 25.2048;
  const lng = home?.longitude ?? 55.2708;
  const region = regionFor(people) ?? { latitude: lat, longitude: lng, latitudeDelta: 0.4, longitudeDelta: 0.4 };
  const who = people.map((p) => p.userId).sort().join();

  useEffect(() => {
    const p = people.find((x) => x.userId === focus);
    if (p) map.current?.animateToRegion({ latitude: p.latitude, longitude: p.longitude, latitudeDelta: 0.02, longitudeDelta: 0.02 }, 450);
    // Only re-centre when the selection changes, not on every location tick.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus]);

  // The map only reads its first region, so move it when somebody starts or stops sharing.
  useEffect(() => {
    map.current?.animateToRegion(region, 450);
    // Not on every location tick: that would fight with someone panning the map.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [who, lat, lng]);

  if (!canDrawMap) {
    return (
      <View style={{ height: 120, borderRadius: 22, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: colors.surfaceAlt }}>
        <Icon name="map" size={30} color={colors.textSecondary} />
        <Text tone="textSecondary">The map isn’t available on Android yet</Text>
      </View>
    );
  }

  return (
    <View style={{ height, borderRadius: 22, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: colors.surfaceAlt }}>
      <MapView
        ref={map}
        style={StyleSheet.absoluteFill}
        initialRegion={region}
        userInterfaceStyle={scheme}
        showsPointsOfInterests={false}
        showsCompass={false}
        pitchEnabled={false}
        toolbarEnabled={false}>
        {people.map((p) =>
          p.accuracy && p.accuracy >= 500 ? (
            <Circle
              key={`${p.userId}-area`}
              center={{ latitude: p.latitude, longitude: p.longitude }}
              radius={p.accuracy}
              fillColor={`${p.color ?? colors.primary}22`}
              strokeColor={`${p.color ?? colors.primary}66`}
              strokeWidth={1}
            />
          ) : null,
        )}
        {people.map((p) => (
          <Marker
            key={p.userId}
            coordinate={{ latitude: p.latitude, longitude: p.longitude }}
            onPress={() => onSelect(p.userId)}
            anchor={{ x: 0.5, y: 1 }}
            tracksViewChanges={false}
            accessibilityLabel={p.name}>
            <View style={{ alignItems: 'center' }}>
              <View style={[styles.pin, { backgroundColor: p.color ?? colors.primary, transform: [{ scale: focus === p.userId ? 1.15 : 1 }], opacity: p.live ? 1 : 0.75 }]}>
                <Text style={styles.pinText}>{initials(p.name)}</Text>
              </View>
              <View style={[styles.tail, { borderTopColor: '#FFFFFF' }]} />
            </View>
          </Marker>
        ))}
      </MapView>
    </View>
  );
}

const styles = StyleSheet.create({
  pin: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 3,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: '0 2px 6px rgba(0,0,0,0.25)',
  },
  pinText: { color: '#FFFFFF', fontWeight: '700', fontSize: 14 },
  tail: { width: 0, height: 0, borderLeftWidth: 6, borderRightWidth: 6, borderTopWidth: 8, borderLeftColor: 'transparent', borderRightColor: 'transparent', marginTop: -1 },
});
