/**
 * Weather from Open-Meteo (free, no key, no account). Only rounded
 * coordinates (about 1 km) are ever sent; nothing about the family is.
 */
import type { IconName } from '@/components/ui';

export interface Weather {
  temp: number;
  feelsLike: number;
  code: number;
  isDay: boolean;
  humidity: number | null;
  wind: number | null;
  days: { date: string; code: number; max: number; min: number; rain: number; uv: number | null }[];
  hours: { time: string; temp: number; code: number; rain: number }[];
}

export interface Coords {
  latitude: number;
  longitude: number;
}

/** About 1 km of precision: enough for weather, not enough to find a house. */
export function roundCoords(c: Coords): Coords {
  return { latitude: Math.round(c.latitude * 100) / 100, longitude: Math.round(c.longitude * 100) / 100 };
}

/** A city for the household's time zone, used until someone allows location. */
const ZONE_CITIES: Record<string, Coords & { city: string }> = {
  'Asia/Dubai': { city: 'Dubai', latitude: 25.2, longitude: 55.27 },
  'Asia/Muscat': { city: 'Muscat', latitude: 23.59, longitude: 58.41 },
  'Asia/Qatar': { city: 'Doha', latitude: 25.29, longitude: 51.53 },
  'Asia/Riyadh': { city: 'Riyadh', latitude: 24.71, longitude: 46.68 },
  'Asia/Bahrain': { city: 'Manama', latitude: 26.23, longitude: 50.59 },
  'Asia/Kuwait': { city: 'Kuwait City', latitude: 29.38, longitude: 47.99 },
  'Asia/Kolkata': { city: 'New Delhi', latitude: 28.61, longitude: 77.21 },
  'Asia/Calcutta': { city: 'New Delhi', latitude: 28.61, longitude: 77.21 },
  'Asia/Karachi': { city: 'Karachi', latitude: 24.86, longitude: 67.0 },
  'Asia/Dhaka': { city: 'Dhaka', latitude: 23.81, longitude: 90.41 },
  'Asia/Singapore': { city: 'Singapore', latitude: 1.35, longitude: 103.82 },
  'Europe/London': { city: 'London', latitude: 51.51, longitude: -0.13 },
  'Europe/Paris': { city: 'Paris', latitude: 48.86, longitude: 2.35 },
  'America/New_York': { city: 'New York', latitude: 40.71, longitude: -74.01 },
  'America/Los_Angeles': { city: 'Los Angeles', latitude: 34.05, longitude: -118.24 },
  'Australia/Sydney': { city: 'Sydney', latitude: -33.87, longitude: 151.21 },
};

export function cityForZone(tz: string | null | undefined) {
  return (tz && ZONE_CITIES[tz]) || null;
}

export function forecastUrl(c: Coords): string {
  const { latitude, longitude } = roundCoords(c);
  const q = [
    `latitude=${latitude}`,
    `longitude=${longitude}`,
    'current=temperature_2m,apparent_temperature,weather_code,is_day,relative_humidity_2m,wind_speed_10m',
    'hourly=temperature_2m,weather_code,precipitation_probability',
    'daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,uv_index_max',
    'timezone=auto',
    'forecast_days=7',
  ];
  return `https://api.open-meteo.com/v1/forecast?${q.join('&')}`;
}

type Raw = {
  current?: Record<string, number>;
  hourly?: { time?: string[]; temperature_2m?: number[]; weather_code?: number[]; precipitation_probability?: (number | null)[] };
  daily?: {
    time?: string[];
    weather_code?: number[];
    temperature_2m_max?: number[];
    temperature_2m_min?: number[];
    precipitation_probability_max?: (number | null)[];
    uv_index_max?: (number | null)[];
  };
};

export function parseForecast(raw: Raw, now: Date = new Date()): Weather {
  const c = raw.current ?? {};
  if (typeof c.temperature_2m !== 'number') throw new Error('No weather data');
  const d = raw.daily ?? {};
  const h = raw.hourly ?? {};
  const days = (d.time ?? []).map((date, i) => ({
    date,
    code: d.weather_code?.[i] ?? 0,
    max: Math.round(d.temperature_2m_max?.[i] ?? 0),
    min: Math.round(d.temperature_2m_min?.[i] ?? 0),
    rain: d.precipitation_probability_max?.[i] ?? 0,
    uv: d.uv_index_max?.[i] ?? null,
  }));
  // Open-Meteo times are local wall-clock strings ("2026-12-01T14:00").
  const hourKey = (t: Date) => `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}T${String(t.getHours()).padStart(2, '0')}`;
  const start = Math.max(0, (h.time ?? []).findIndex((t) => t.startsWith(hourKey(now))));
  const hours = (h.time ?? []).slice(start, start + 12).map((time, j) => ({
    time,
    temp: Math.round(h.temperature_2m?.[start + j] ?? 0),
    code: h.weather_code?.[start + j] ?? 0,
    rain: h.precipitation_probability?.[start + j] ?? 0,
  }));
  return {
    temp: Math.round(c.temperature_2m),
    feelsLike: Math.round(c.apparent_temperature ?? c.temperature_2m),
    code: c.weather_code ?? 0,
    isDay: c.is_day !== 0,
    humidity: c.relative_humidity_2m ?? null,
    wind: c.wind_speed_10m ?? null,
    days,
    hours,
  };
}

/** WMO weather codes in plain words with an icon. */
export function describeWeather(code: number, isDay = true): { label: string; icon: IconName } {
  if (code === 0) return { label: isDay ? 'Clear' : 'Clear night', icon: isDay ? 'sunny' : 'moon' };
  if (code <= 2) return { label: 'Partly cloudy', icon: isDay ? 'partly-sunny' : 'cloudy-night' };
  if (code === 3) return { label: 'Cloudy', icon: 'cloudy' };
  if (code === 45 || code === 48) return { label: 'Foggy', icon: 'cloud' };
  if (code >= 51 && code <= 57) return { label: 'Drizzle', icon: 'rainy' };
  if (code >= 61 && code <= 67) return { label: 'Rain', icon: 'rainy' };
  if (code >= 71 && code <= 77) return { label: 'Snow', icon: 'snow' };
  if (code >= 80 && code <= 82) return { label: 'Showers', icon: 'rainy' };
  if (code >= 85 && code <= 86) return { label: 'Snow showers', icon: 'snow' };
  if (code >= 95) return { label: 'Thunderstorms', icon: 'thunderstorm' };
  return { label: 'Mixed', icon: 'partly-sunny' };
}

/** Small, practical notes for a family's day. */
export function familyHints(w: Weather): string[] {
  const today = w.days[0];
  const hints: string[] = [];
  if (!today) return hints;
  if (today.rain >= 50) hints.push(`Rain is likely today (${today.rain}%). Pack umbrellas for the school run.`);
  if (today.uv !== null && today.uv >= 8) hints.push('UV is very high around midday. Sunscreen and caps for the kids.');
  else if (today.uv !== null && today.uv >= 6) hints.push('UV is high at midday. Shade for outdoor play.');
  if (today.max >= 40) hints.push(`It reaches ${today.max}° today. Keep water bottles full and plan outdoor time for the evening.`);
  else if (today.max >= 35) hints.push(`A hot one at ${today.max}°. Good day for indoor plans after lunch.`);
  if (today.min <= 5) hints.push(`Down to ${today.min}° tonight. Warm layers for early starts.`);
  if (w.wind !== null && w.wind >= 40) hints.push('Strong winds today. Bring in anything loose from the balcony.');
  if (hints.length === 0) hints.push(today.max >= 20 && today.max <= 32 && today.rain < 30 ? 'Pleasant weather today. Nice for a family walk or the park.' : 'No weather worries today.');
  return hints;
}
