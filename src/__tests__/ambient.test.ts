import { ambientColors, resolveEffect, schemeFor, seeded, weatherEffect } from '@/theme/ambient';
import { colors } from '@/theme/tokens';

const w = (code: number, temp = 24, feelsLike = temp, humidity: number | null = 50) => ({ code, temp, feelsLike, humidity });

describe('schemeFor', () => {
  it('Sky mode is light by day and dark at night', () => {
    expect(schemeFor('sky', 'light', 'dawn')).toBe('light');
    expect(schemeFor('sky', 'light', 'day')).toBe('light');
    expect(schemeFor('sky', 'light', 'dusk')).toBe('light');
    expect(schemeFor('sky', 'light', 'night')).toBe('dark');
  });
  it('fixed modes ignore the clock, Phone follows the phone', () => {
    expect(schemeFor('dark', 'light', 'day')).toBe('dark');
    expect(schemeFor('light', 'dark', 'night')).toBe('light');
    expect(schemeFor('system', 'dark', 'day')).toBe('dark');
  });
});

describe('ambientColors', () => {
  it('tints the background by time of day only in Sky mode', () => {
    expect(ambientColors('light', 'light', 'dawn')).toEqual(colors.light);
    const dawn = ambientColors('sky', 'light', 'dawn');
    const dusk = ambientColors('sky', 'light', 'dusk');
    expect(dawn.background).not.toBe(dusk.background);
    // Text colours never change, so contrast stays the same.
    expect(dawn.text).toBe(colors.light.text);
    expect(ambientColors('sky', 'dark', 'night').text).toBe(colors.dark.text);
  });
});

describe('weatherEffect', () => {
  it('maps WMO codes to an effect', () => {
    expect(weatherEffect(null)).toBe('none');
    expect(weatherEffect(w(0))).toBe('clear');
    expect(weatherEffect(w(1))).toBe('clear');
    expect(weatherEffect(w(3))).toBe('none');
    expect(weatherEffect(w(61))).toBe('rain');
    expect(weatherEffect(w(53))).toBe('rain');
    expect(weatherEffect(w(81))).toBe('rain');
    expect(weatherEffect(w(95))).toBe('storm');
    expect(weatherEffect(w(73, -2))).toBe('snow');
    expect(weatherEffect(w(86, -2))).toBe('snow');
    expect(weatherEffect(w(45))).toBe('fog');
  });
  it('heat and humidity come from readings when nothing falls', () => {
    expect(weatherEffect(w(0, 41))).toBe('heat');
    expect(weatherEffect(w(1, 33, 39))).toBe('heat');
    expect(weatherEffect(w(1, 30, 33, 85))).toBe('humid');
    expect(weatherEffect(w(1, 15, 15, 90))).toBe('clear');
    expect(weatherEffect(w(2, 15, 15, 90))).toBe('none');
    // Rain wins over heat.
    expect(weatherEffect(w(63, 36))).toBe('rain');
  });
});

describe('resolveEffect', () => {
  it('a picked weather wins over the forecast, even with live effects off', () => {
    expect(resolveEffect('snow', true, 'rain')).toBe('snow');
    expect(resolveEffect('snow', false, 'rain')).toBe('snow');
    expect(resolveEffect('live', true, 'rain')).toBe('rain');
    expect(resolveEffect('live', false, 'rain')).toBe('none');
  });
});

describe('seeded', () => {
  it('gives the same numbers for the same seed', () => {
    const a = seeded(5);
    const b = seeded(5);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
    expect(a()).toBeGreaterThanOrEqual(0);
  });
});
