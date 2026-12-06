import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect } from 'react';

import { resolveEffect, weatherEffect, type WeatherEffect } from '@/theme/ambient';
import { useAppearance } from '@/theme/theme-provider';

import { useLocalWeather, useLocationAccess, useWeather } from './api';

/** The weather drawn on screen: the one picked in Appearance, or the live forecast. */
export function useSkyEffect(timezone: string | null | undefined): WeatherEffect {
  const { effects, weather } = useAppearance();
  // Only fetch the forecast when it is needed.
  const forecast = useWeather(timezone);
  return resolveEffect(weather, effects, weatherEffect(forecast.data?.weather));
}

const ASKED_KEY = 'onehome.weather-location-asked.v1';

/**
 * Ask once per device for location, so live weather is where the family
 * actually is. If the person says no, the household's home city is used,
 * and they can ask again from Appearance or Weather.
 */
export function useAskForLocationOnce(enabled: boolean) {
  const access = useLocationAccess();
  const ask = useLocalWeather();
  const { mutate } = ask;
  useEffect(() => {
    if (!enabled || access.data !== 'undetermined') return;
    let cancelled = false;
    AsyncStorage.getItem(ASKED_KEY)
      .then((asked) => {
        if (asked || cancelled) return;
        AsyncStorage.setItem(ASKED_KEY, '1').catch(() => undefined);
        mutate();
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [enabled, access.data, mutate]);
}
