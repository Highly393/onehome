/**
 * Where this phone is, for the forecast. Native uses expo-location; the web
 * build has its own file that uses the browser's location.
 */
import * as Location from 'expo-location';

import { roundCoords, type Coords } from './weather';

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
  const pos = (await Location.getLastKnownPositionAsync({ maxAge: 30 * 60_000 })) ?? (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Low }));
  const coords = roundCoords(pos.coords);
  let place = 'Your area';
  try {
    const [g] = await Location.reverseGeocodeAsync(coords);
    place = g?.city || g?.subregion || g?.region || place;
  } catch {
    // Keep the generic name.
  }
  return { ...coords, place };
}
