import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { devicePlace, locationAccess, requestLocationAccess } from './device-location';
import { cityForZone, forecastUrl, parseForecast, type Coords, type Weather } from './weather';

export interface WeatherResult {
  weather: Weather;
  place: string;
  /** Rounded to about 1 km. Missing on forecasts saved by an older version. */
  coords?: Coords;
  fromDevice: boolean;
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
      return { weather: parseForecast(await res.json()), place: where.place, coords: { latitude: where.latitude, longitude: where.longitude }, fromDevice: !!device };
    },
  });
}

/** Ask for location so the forecast matches where you are. */
export function useLocalWeather() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: requestLocationAccess,
    onSuccess: (ok) => {
      qc.invalidateQueries({ queryKey: ['location-access'] });
      if (ok) qc.invalidateQueries({ queryKey: ['weather'] });
    },
  });
}

/** Whether this device lets OneHome use its location for the forecast. */
export function useLocationAccess() {
  return useQuery({ queryKey: ['location-access'], queryFn: locationAccess, staleTime: 60_000 });
}
