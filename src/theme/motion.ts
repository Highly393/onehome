import { cubicBezier } from 'react-native-reanimated';

/** Strong ease-out for anything entering or changing on screen. */
export const EASE_OUT = cubicBezier(0.23, 1, 0.32, 1);
/** A small overshoot, used only where something "lands" (a tick, a badge). */
export const EASE_POP = cubicBezier(0.34, 1.56, 0.64, 1);

/** The welcome slider's underline glide. */
export const EASE_GLIDE = cubicBezier(0.65, 0, 0.35, 1);
