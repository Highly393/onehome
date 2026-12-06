import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';

import { skyPhase, type SkyPhase } from '@/features/home/day-context';

import { ambientColors, isSkyChoice, isWeatherChoice, schemeFor, type AppearanceMode, type SkyChoice, type WeatherChoice } from './ambient';
import { radius, spacing, typography, type ColorScheme, type ThemeColors } from './tokens';

export interface Theme {
  scheme: ColorScheme;
  colors: ThemeColors;
  spacing: typeof spacing;
  radius: typeof radius;
  typography: typeof typography;
  /** The part of the day shown: the real one, or the one picked in Appearance. */
  phase: SkyPhase;
}

export interface Appearance {
  mode: AppearanceMode;
  setMode: (mode: AppearanceMode) => void;
  /** Rain, snow, heat and haze drawn over the app from the forecast. */
  effects: boolean;
  setEffects: (on: boolean) => void;
  /** Live weather from the forecast, or a weather the person picked. Saved per device. */
  weather: WeatherChoice;
  setWeather: (choice: WeatherChoice) => void;
  /** The real time of day, or a fixed sunrise, day, sunset or night. Saved per device. */
  sky: SkyChoice;
  setSky: (choice: SkyChoice) => void;
}

interface Saved {
  mode: AppearanceMode;
  effects: boolean;
  weather: WeatherChoice;
  sky: SkyChoice;
}

const ThemeContext = createContext<Theme | null>(null);
const AppearanceContext = createContext<Appearance | null>(null);

const STORAGE_KEY = 'onehome.appearance.v1';

/** The time of day, checked once a minute so colours drift with the real sky. */
function usePhase(): SkyPhase {
  const [phase, setPhase] = useState<SkyPhase>(() => skyPhase(new Date()));
  useEffect(() => {
    const id = setInterval(() => setPhase(skyPhase(new Date())), 60_000);
    return () => clearInterval(id);
  }, []);
  return phase;
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const system: ColorScheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const realPhase = usePhase();
  const [saved, setSaved] = useState<Saved>({ mode: 'sky', effects: true, weather: 'live', sky: 'live' });
  const { mode, effects, weather, sky } = saved;
  const phase = sky === 'live' ? realPhase : sky;

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        if (!raw) return;
        const raw2 = JSON.parse(raw) as Partial<Saved>;
        setSaved((cur) => ({
          mode: raw2.mode && ['sky', 'system', 'light', 'dark'].includes(raw2.mode) ? raw2.mode : cur.mode,
          effects: typeof raw2.effects === 'boolean' ? raw2.effects : cur.effects,
          weather: isWeatherChoice(raw2.weather) ? raw2.weather : cur.weather,
          sky: isSkyChoice(raw2.sky) ? raw2.sky : cur.sky,
        }));
      })
      .catch(() => undefined);
  }, []);

  const update = useCallback((patch: Partial<Saved>) => {
    setSaved((cur) => {
      const next = { ...cur, ...patch };
      AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => undefined);
      return next;
    });
  }, []);
  const setMode = useCallback((m: AppearanceMode) => update({ mode: m }), [update]);
  const setEffects = useCallback((on: boolean) => update({ effects: on }), [update]);
  const setWeather = useCallback((w: WeatherChoice) => update({ weather: w }), [update]);
  const setSky = useCallback((c: SkyChoice) => update({ sky: c }), [update]);

  const scheme = schemeFor(mode, system, phase);
  const theme = useMemo<Theme>(
    () => ({ scheme, colors: ambientColors(mode, scheme, phase), spacing, radius, typography, phase }),
    [mode, scheme, phase],
  );
  const appearance = useMemo<Appearance>(
    () => ({ mode, setMode, effects, setEffects, weather, setWeather, sky, setSky }),
    [mode, setMode, effects, setEffects, weather, setWeather, sky, setSky],
  );

  return (
    <AppearanceContext.Provider value={appearance}>
      <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>
    </AppearanceContext.Provider>
  );
}

export function useTheme(): Theme {
  const theme = useContext(ThemeContext);
  if (!theme) throw new Error('useTheme must be used inside ThemeProvider');
  return theme;
}

export function useAppearance(): Appearance {
  const a = useContext(AppearanceContext);
  if (!a) throw new Error('useAppearance must be used inside ThemeProvider');
  return a;
}
