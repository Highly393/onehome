/**
 * "Sky" appearance: the app's colours follow the time of day, and light
 * weather effects follow the real forecast. Pure helpers, unit tested.
 */
import type { SkyPhase } from '@/features/home/day-context';

import { colors, type ColorScheme, type ThemeColors } from './tokens';

/** How the person wants the app to look. "sky" is the default. */
export type AppearanceMode = 'sky' | 'system' | 'light' | 'dark';

export const APPEARANCE_MODES: { value: AppearanceMode; label: string }[] = [
  { value: 'sky', label: 'Sky' },
  { value: 'system', label: 'Phone' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

/** Which weather is drawn over the app. "clear" is sunshine by day and stars at night. */
export type WeatherEffect = 'none' | 'clear' | 'rain' | 'storm' | 'snow' | 'heat' | 'humid' | 'fog';

/** The weather the person picked: the live forecast, or one they like. */
export type WeatherChoice = 'live' | WeatherEffect;
/** The time of day the person picked: the real clock, or a fixed part of the day. */
export type SkyChoice = 'live' | SkyPhase;

export const WEATHER_CHOICES: { value: WeatherChoice; label: string }[] = [
  { value: 'live', label: 'Live' },
  { value: 'clear', label: 'Clear' },
  { value: 'none', label: 'Cloudy' },
  { value: 'rain', label: 'Rain' },
  { value: 'storm', label: 'Storm' },
  { value: 'snow', label: 'Snow' },
  { value: 'heat', label: 'Heat' },
  { value: 'humid', label: 'Humid' },
  { value: 'fog', label: 'Fog' },
];

export const SKY_CHOICES: { value: SkyChoice; label: string }[] = [
  { value: 'live', label: 'Live' },
  { value: 'dawn', label: 'Sunrise' },
  { value: 'day', label: 'Day' },
  { value: 'dusk', label: 'Sunset' },
  { value: 'night', label: 'Night' },
];

export function isWeatherChoice(v: unknown): v is WeatherChoice {
  return typeof v === 'string' && WEATHER_CHOICES.some((c) => c.value === v);
}
export function isSkyChoice(v: unknown): v is SkyChoice {
  return typeof v === 'string' && SKY_CHOICES.some((c) => c.value === v);
}

/** What is drawn: the picked weather wins over the forecast; switched off draws nothing. */
export function resolveEffect(choice: WeatherChoice, enabled: boolean, live: WeatherEffect): WeatherEffect {
  if (choice !== 'live') return choice;
  return enabled ? live : 'none';
}

/** Sky mode is light by day and dark at night. */
export function schemeFor(mode: AppearanceMode, system: ColorScheme, phase: SkyPhase): ColorScheme {
  if (mode === 'light' || mode === 'dark') return mode;
  if (mode === 'system') return system;
  return phase === 'night' ? 'dark' : 'light';
}

/**
 * Soft washes for each part of the day. Only the page background, the accent and the
 * hero change: cards stay white (or near-black) so text contrast never moves.
 */
const PHASE_TINTS: Record<SkyPhase, Record<ColorScheme, Partial<ThemeColors>>> = {
  dawn: {
    light: { background: '#FBF1E8', surfaceAlt: '#F3E6DA', primary: '#E8613C', primaryPressed: '#CF5230', primarySoft: 'rgba(232,97,60,0.12)', hero: '#5A2E1F' },
    dark: { background: '#140B08', surface: '#21160F', surfaceAlt: '#2E2017', primary: '#FF8A5B', primaryPressed: '#FFA27C', primarySoft: 'rgba(255,138,91,0.16)', hero: '#21160F' },
  },
  day: {
    light: { background: '#EEF3FA', surfaceAlt: '#E2E9F3', primary: '#E8613C', primaryPressed: '#CF5230', primarySoft: 'rgba(232,97,60,0.11)', hero: '#16294A' },
    dark: { background: '#050A14', surface: '#121A28', surfaceAlt: '#1D2738', primary: '#FF7A52', primaryPressed: '#FF9370', primarySoft: 'rgba(255,122,82,0.16)', hero: '#121A28' },
  },
  dusk: {
    light: { background: '#F8EDF1', surfaceAlt: '#EEDFE6', primary: '#D9486F', primaryPressed: '#BF3A5E', primarySoft: 'rgba(217,72,111,0.12)', hero: '#3D1B47' },
    dark: { background: '#120814', surface: '#1F1424', surfaceAlt: '#2C1F33', primary: '#FF6F91', primaryPressed: '#FF8DA8', primarySoft: 'rgba(255,111,145,0.16)', hero: '#1F1424' },
  },
  night: {
    light: { background: '#EDEEF6', surfaceAlt: '#E0E2EE', primary: '#5B5BD6', primaryPressed: '#4A4AC0', primarySoft: 'rgba(91,91,214,0.12)', hero: '#121735' },
    dark: { background: '#04050D', surface: '#11131F', surfaceAlt: '#1C1F2E', border: 'rgba(110,116,160,0.32)', primary: '#8E8CFF', primaryPressed: '#A7A5FF', primarySoft: 'rgba(142,140,255,0.16)', hero: '#11131F' },
  },
};

/** The colours for a scheme, tinted by the time of day when Sky mode is on. */
export function ambientColors(mode: AppearanceMode, scheme: ColorScheme, phase: SkyPhase): ThemeColors {
  if (mode !== 'sky') return colors[scheme];
  return { ...colors[scheme], ...PHASE_TINTS[phase][scheme] };
}

/** The minimum the effects need from a forecast. */
export interface WeatherNow {
  code: number;
  temp: number;
  feelsLike: number;
  humidity: number | null;
}

/** WMO code and readings to one effect. Precipitation wins over temperature. */
export function weatherEffect(w: WeatherNow | null | undefined): WeatherEffect {
  if (!w) return 'none';
  const { code } = w;
  if (code >= 95) return 'storm';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return 'rain';
  if (code === 45 || code === 48) return 'fog';
  if (w.temp >= 35 || w.feelsLike >= 38) return 'heat';
  if (w.humidity !== null && w.humidity >= 80 && w.temp >= 22) return 'humid';
  if (code <= 1) return 'clear';
  return 'none';
}

/** Sky-card gradients for weather that changes how the sky looks. */
export const weatherGradients: Partial<Record<WeatherEffect, Record<'day' | 'night', { gradient: string; base: string }>>> = {
  rain: {
    day: { gradient: 'linear-gradient(160deg, #8FA6BD 0%, #5E7894 60%, #445C78 100%)', base: '#5E7894' },
    night: { gradient: 'linear-gradient(165deg, #2B3A4E 0%, #1A2536 60%, #0F1724 100%)', base: '#1A2536' },
  },
  storm: {
    day: { gradient: 'linear-gradient(160deg, #6E7890 0%, #474F68 60%, #2E3449 100%)', base: '#474F68' },
    night: { gradient: 'linear-gradient(165deg, #252A3D 0%, #161A2A 60%, #0B0E1A 100%)', base: '#161A2A' },
  },
  snow: {
    day: { gradient: 'linear-gradient(160deg, #C9DCEF 0%, #96B4D6 60%, #7898C0 100%)', base: '#96B4D6' },
    night: { gradient: 'linear-gradient(165deg, #3A4A6A 0%, #26324D 60%, #161E33 100%)', base: '#26324D' },
  },
  heat: {
    day: { gradient: 'linear-gradient(150deg, #FFD36E 0%, #FF9A4D 55%, #F0603A 100%)', base: '#FF9A4D' },
    night: { gradient: 'linear-gradient(165deg, #4A2A3A 0%, #2A1730 60%, #150C1E 100%)', base: '#2A1730' },
  },
  fog: {
    day: { gradient: 'linear-gradient(160deg, #C4CCD6 0%, #9AA6B4 60%, #7C8898 100%)', base: '#9AA6B4' },
    night: { gradient: 'linear-gradient(165deg, #30363F 0%, #20252D 60%, #12161C 100%)', base: '#20252D' },
  },
};

/** A tiny seeded random so particle layouts are stable between renders. */
export function seeded(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
