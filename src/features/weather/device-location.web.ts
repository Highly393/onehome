/**
 * Web: the browser's own location prompt. Only rounded positions leave the
 * browser: about 1 km to Open-Meteo for the forecast, and about 500 m to
 * OpenStreetMap if the person turns on their neighbourhood picture.
 */
import { roundCoords, type Coords } from './weather';

export type LocationAccess = 'granted' | 'denied' | 'undetermined' | 'unavailable';

// Safari before 16 has no Permissions API for location, so remember a yes here.
const ALLOWED_KEY = 'onehome.location-allowed.v1';

function geo(): Geolocation | null {
  return typeof navigator !== 'undefined' && navigator.geolocation ? navigator.geolocation : null;
}

function remembered(): boolean {
  try {
    return globalThis.localStorage?.getItem(ALLOWED_KEY) === '1';
  } catch {
    return false;
  }
}

function remember(on: boolean) {
  try {
    if (on) globalThis.localStorage?.setItem(ALLOWED_KEY, '1');
    else globalThis.localStorage?.removeItem(ALLOWED_KEY);
  } catch {
    // Private mode: the browser will simply ask again next time.
  }
}

function position(maximumAge: number): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    const g = geo();
    if (!g) return reject(new Error('No location in this browser'));
    g.getCurrentPosition(resolve, reject, { enableHighAccuracy: false, maximumAge, timeout: 15_000 });
  });
}

export async function locationAccess(): Promise<LocationAccess> {
  if (!geo()) return 'unavailable';
  try {
    const status = await navigator.permissions?.query({ name: 'geolocation' as PermissionName });
    if (status) {
      if (status.state === 'granted') return 'granted';
      if (status.state === 'denied') return 'denied';
      return remembered() ? 'granted' : 'undetermined';
    }
  } catch {
    // Fall through to what we remember.
  }
  return remembered() ? 'granted' : 'undetermined';
}

/** Shows the browser's location prompt. True when the person allowed it. */
export async function requestLocationAccess(): Promise<boolean> {
  try {
    await position(30 * 60_000);
    remember(true);
    return true;
  } catch (e) {
    // Code 1 is "permission denied"; a timeout still means we were allowed.
    const denied = (e as GeolocationPositionError)?.code === 1;
    if (denied) remember(false);
    return !denied && !!geo();
  }
}

export async function devicePlace(): Promise<(Coords & { place: string }) | null> {
  if ((await locationAccess()) !== 'granted') return null;
  try {
    const pos = await position(30 * 60_000);
    remember(true);
    return { ...roundCoords(pos.coords), place: 'Your location' };
  } catch (e) {
    if ((e as GeolocationPositionError)?.code === 1) remember(false);
    return null;
  }
}

/** Where this device is exactly, to pick out your own house. The answer stays in the browser. */
export async function precisePosition(): Promise<(Coords & { accuracy: number }) | null> {
  const g = geo();
  if (!g) return null;
  return new Promise((resolve) => {
    g.getCurrentPosition(
      ({ coords }) => resolve({ latitude: coords.latitude, longitude: coords.longitude, accuracy: coords.accuracy }),
      () => resolve(null),
      { enableHighAccuracy: true, maximumAge: 60_000, timeout: 15_000 },
    );
  });
}
