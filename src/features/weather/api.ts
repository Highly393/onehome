import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Location from 'expo-location';

import { cityForZone, forecastUrl, parseForecast, roundCoords, type Coords, type Weather } from './weather';

export interface WeatherResult {
  weather: Weather;
  place: string;
  fromDevice: boolean;
}

async function devicePlace(): Promise<(Coords & { place: string }) | null> {
  if (process.env.EXPO_OS === 'web') return null;
  const perm = await Location.getForegroundPermissionsAsync();
  if (perm.status !== 'granted') return null;
  const pos = (await Location.getLastKnownPositionAsync({ maxAge: 30 * 60_000 })) ?? (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Low }));
  const coords = roundCoords(pos.coords);
  let place = 'Your area';
  try {
    const [g] = await Location.reverseGeocodeAsync(coords);
    place = g?.city || g?.subregion || g?.region || place;
  } catch {
    // Keep the generic name.
  }
  return { ...coords, place };
}

/** Today's weather where the phone is, or in the household's home city. */
export function useWeather(timezone: string | null | undefined) {
  return useQuery({
    queryKey: ['weather', timezone ?? ''],
    staleTime: 30 * 60_000,
    queryFn: async (): Promise<WeatherResult | null> => {
      const device = await devicePlace().catch(() => null);
      const zone = cityForZone(timezone);
      const where = device ?? (zone ? { latitude: zone.latitude, longitude: zone.longitude, place: zone.city } : null);
      if (!where) return null;
      const res = await fetch(forecastUrl(where));
      if (!res.ok) throw new Error('Weather is unavailable right now.');
      return { weather: parseForecast(await res.json()), place: where.place, fromDevice: !!device };
    },
  });
}

/** Ask for location so the forecast matches where you are. */
export function useLocalWeather() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => (await Location.requestForegroundPermissionsAsync()).status === 'granted',
    onSuccess: (ok) => ok && qc.invalidateQueries({ queryKey: ['weather'] }),
  });
}
