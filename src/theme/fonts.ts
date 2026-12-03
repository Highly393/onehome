import { Baloo2_800ExtraBold } from '@expo-google-fonts/baloo-2';
import { Doto_800ExtraBold, Doto_900Black } from '@expo-google-fonts/doto';
import { Poppins_400Regular, Poppins_500Medium, Poppins_600SemiBold, Poppins_700Bold } from '@expo-google-fonts/poppins';
import type { TextStyle } from 'react-native';

/** Bundled with the app, so they work offline and in Expo Go. */
export const FONT_FILES = { Poppins_400Regular, Poppins_500Medium, Poppins_600SemiBold, Poppins_700Bold, Baloo2_800ExtraBold, Doto_800ExtraBold, Doto_900Black };

export const fonts = {
  regular: 'Poppins_400Regular',
  medium: 'Poppins_500Medium',
  semibold: 'Poppins_600SemiBold',
  bold: 'Poppins_700Bold',
  logo: 'Baloo2_800ExtraBold',
  /** Dot-matrix display face for big headings and numbers. */
  dot: 'Doto_900Black',
  dotSoft: 'Doto_800ExtraBold',
} as const;

/**
 * Custom fonts ship one file per weight, so a weight has to become a family.
 * (Setting fontWeight on a custom family makes iOS fall back or fake it.)
 */
export function familyFor(weight: TextStyle['fontWeight']): string {
  const w = typeof weight === 'number' ? weight : weight === 'bold' ? 700 : Number(weight ?? 400) || 400;
  if (w >= 700) return fonts.bold;
  if (w >= 600) return fonts.semibold;
  if (w >= 500) return fonts.medium;
  return fonts.regular;
}
