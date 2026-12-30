/**
 * Where this phone is, for the forecast. Native uses expo-location; the web
 * build has its own file that uses the browser's location.
 */
import * as Location from 'expo-location';

import { withTimeout } from '@/lib/timeout';

import { roundCoords, type Coords } from './weather';

/** How long to wait for a fresh position before falling back to the home city. */
const FIX_TIMEOUT_MS = 8_000;

export type LocationAccess = 'granted' | 'denied' | 'undetermined' | 'unavailable';

/** The current permission, without asking. */
export async function locationAccess(): Promise<LocationAccess> {
  const perm = await Location.getForegroundPermissionsAsync();
  if (perm.status === 'granted') return 'granted';
  return perm.canAskAgain ? 'undetermined' : 'denied';
}

/** Ask for location. True when the person allowed it. */
export async function requestLocationAccess(): Promise<boolean> {
  return (await Location.requestForegroundPermissionsAsync()).status === 'granted';
}

/** The phone's rough position and place name, or null when location is not allowed. */
export async function devicePlace(): Promise<(Coords & { place: string }) | null> {
  const perm = await Location.getForegroundPermissionsAsync();
  if (perm.status !== 'granted') return null;
  // Location services can be switched off even with permission (common on Android).
  if (!(await Location.hasServicesEnabledAsync().catch(() => true))) return null;
  const pos = (await Location.getLastKnownPositionAsync({ maxAge: 30 * 60_000 }).catch(() => null)) ?? (await withTimeout(Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Low }), FIX_TIMEOUT_MS));
  // No fix in time (indoors, no signal): use the household's home city instead of waiting.
  if (!pos) return null;
  const coords = roundCoords(pos.coords);
  let place = 'Your area';
  try {
    const [g] = (await withTimeout(Location.reverseGeocodeAsync(coords), 4_000)) ?? [];
    place = g?.city || g?.subregion || g?.region || place;
  } catch {
    // Keep the generic name.
  }
  return { ...coords, place };
}

/** Where the phone is exactly, to pick out your own house. The answer stays on the phone. */
export async function precisePosition(): Promise<(Coords & { accuracy: number }) | null> {
  const pos = await withTimeout(Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }), 15_000);
  return pos ? { latitude: pos.coords.latitude, longitude: pos.coords.longitude, accuracy: pos.coords.accuracy ?? 0 } : null;
}
