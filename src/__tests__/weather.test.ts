import { cityForZone, describeWeather as describeCode, familyHints, forecastUrl, parseForecast, roundCoords } from '@/features/weather/weather';

const raw = {
  current: { temperature_2m: 31.4, apparent_temperature: 34.2, weather_code: 1, is_day: 1, relative_humidity_2m: 55, wind_speed_10m: 12 },
  hourly: {
    time: ['2026-12-01T13:00', '2026-12-01T14:00', '2026-12-01T15:00'],
    temperature_2m: [30.6, 31.2, 31.9],
    weather_code: [1, 2, 3],
    precipitation_probability: [0, 5, 10],
  },
  daily: {
    time: ['2026-12-01', '2026-12-02'],
    weather_code: [1, 61],
    temperature_2m_max: [36.4, 29],
    temperature_2m_min: [24.2, 22],
    precipitation_probability_max: [10, 70],
    uv_index_max: [8.5, 4],
  },
};

describe('weather', () => {
  it('only sends coordinates rounded to about 1 km', () => {
    expect(roundCoords({ latitude: 25.204849, longitude: 55.270783 })).toEqual({ latitude: 25.2, longitude: 55.27 });
    expect(forecastUrl({ latitude: 25.204849, longitude: 55.270783 })).toContain('latitude=25.2&longitude=55.27&');
  });

  it('parses a forecast from the current hour', () => {
    const w = parseForecast(raw, new Date(2026, 11, 1, 14, 20));
    expect(w.temp).toBe(31);
    expect(w.feelsLike).toBe(34);
    expect(w.hours[0]).toEqual({ time: '2026-12-01T14:00', temp: 31, code: 2, rain: 5 });
    expect(w.days[1]).toMatchObject({ max: 29, rain: 70 });
  });

  it('rejects an empty response', () => {
    expect(() => parseForecast({})).toThrow();
  });

  it('describes weather codes', () => {
    expect(describeCode(0).label).toBe('Clear');
    expect(describeCode(0, false).icon).toBe('moon');
    expect(describeCode(63).label).toBe('Rain');
    expect(describeCode(95).icon).toBe('thunderstorm');
  });

  it('gives practical family hints', () => {
    const w = parseForecast(raw, new Date(2026, 11, 1, 14));
    const hints = familyHints(w);
    expect(hints.some((h) => h.includes('Sunscreen'))).toBe(true);
    expect(hints.some((h) => h.includes('36°'))).toBe(true);
    const rainy = familyHints({ ...w, days: [w.days[1]!] });
    expect(rainy[0]).toContain('umbrellas');
  });

  it('falls back to a city for the household time zone', () => {
    expect(cityForZone('Asia/Dubai')?.city).toBe('Dubai');
    expect(cityForZone('Mars/Olympus')).toBeNull();
  });
});
