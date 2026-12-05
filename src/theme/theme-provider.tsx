import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';

import { skyPhase, type SkyPhase } from '@/features/home/day-context';

import { ambientColors, schemeFor, type AppearanceMode, type WeatherEffect } from './ambient';
import { radius, spacing, typography, type ColorScheme, type ThemeColors } from './tokens';

export interface Theme {
  scheme: ColorScheme;
  colors: ThemeColors;
  spacing: typeof spacing;
  radius: typeof radius;
  typography: typeof typography;
  /** The part of the day right now (dawn, day, dusk, night). */
  phase: SkyPhase;
}

export interface Appearance {
  mode: AppearanceMode;
  setMode: (mode: AppearanceMode) => void;
  /** Rain, snow, heat and haze drawn over the app from the forecast. */
  effects: boolean;
  setEffects: (on: boolean) => void;
  /** Try an effect for a few seconds from the Appearance screen. Not saved. */
  preview: WeatherEffect | null;
  setPreview: (effect: WeatherEffect | null) => void;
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
  const phase = usePhase();
  const [mode, setModeState] = useState<AppearanceMode>('sky');
  const [effects, setEffectsState] = useState(true);
  const [preview, setPreview] = useState<WeatherEffect | null>(null);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        if (!raw) return;
        const saved = JSON.parse(raw) as { mode?: AppearanceMode; effects?: boolean };
        if (saved.mode && ['sky', 'system', 'light', 'dark'].includes(saved.mode)) setModeState(saved.mode);
        if (typeof saved.effects === 'boolean') setEffectsState(saved.effects);
      })
      .catch(() => undefined);
  }, []);

  const save = useCallback((next: { mode: AppearanceMode; effects: boolean }) => {
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => undefined);
  }, []);

  const setMode = useCallback(
    (m: AppearanceMode) => {
      setModeState(m);
      save({ mode: m, effects });
    },
    [effects, save],
  );
  const setEffects = useCallback(
    (on: boolean) => {
      setEffectsState(on);
      save({ mode, effects: on });
    },
    [mode, save],
  );

  const scheme = schemeFor(mode, system, phase);
  const theme = useMemo<Theme>(
    () => ({ scheme, colors: ambientColors(mode, scheme, phase), spacing, radius, typography, phase }),
    [mode, scheme, phase],
  );
  const appearance = useMemo<Appearance>(
    () => ({ mode, setMode, effects, setEffects, preview, setPreview }),
    [mode, setMode, effects, setEffects, preview],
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
