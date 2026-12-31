/** Pure helpers for the family map: freshness, distance and labels. */

export type Freshness = 'live' | 'recent' | 'stale';

/** Live under 5 minutes, recent under 2 hours, otherwise stale. */
export function freshness(updatedAt: string, now: Date = new Date()): Freshness {
  const mins = (now.getTime() - new Date(updatedAt).getTime()) / 60_000;
  if (mins < 5) return 'live';
  if (mins < 120) return 'recent';
  return 'stale';
}

export function seenLabel(updatedAt: string, now: Date = new Date()): string {
  const mins = Math.max(0, Math.round((now.getTime() - new Date(updatedAt).getTime()) / 60_000));
  if (mins < 1) return 'Now';
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return days === 1 ? 'Yesterday' : `${days} days ago`;
}

/** Great-circle distance in metres. */
export function distanceM(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }): number {
  const R = 6_371_000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.latitude - a.latitude);
  const dLng = toRad(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.latitude)) * Math.cos(toRad(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function distanceLabel(m: number): string {
  if (m < 100) return 'With you';
  if (m < 1000) return `${Math.round(m / 10) * 10} m away`;
  if (m < 10_000) return `${(m / 1000).toFixed(1)} km away`;
  return `${Math.round(m / 1000)} km away`;
}

/** A short place name from a reverse-geocode result, e.g. "Dubai Marina, Dubai". */
export function placeLabel(g: { name?: string | null; district?: string | null; subregion?: string | null; city?: string | null; region?: string | null } | undefined): string | null {
  if (!g) return null;
  const area = g.district || g.subregion || g.name;
  const city = g.city || g.region;
  const parts = [area, city].filter((p, i, all): p is string => !!p && all.indexOf(p) === i);
  const label = parts.join(', ').trim();
  return label ? label.slice(0, 80) : null;
}

/** A region that fits every point with some padding. */
export function regionFor(points: { latitude: number; longitude: number }[]) {
  if (points.length === 0) return null;
  const lats = points.map((p) => p.latitude);
  const lngs = points.map((p) => p.longitude);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs);
  const maxLng = Math.max(...lngs);
  return {
    latitude: (minLat + maxLat) / 2,
    longitude: (minLng + maxLng) / 2,
    latitudeDelta: Math.max(0.02, (maxLat - minLat) * 1.6),
    longitudeDelta: Math.max(0.02, (maxLng - minLng) * 1.6),
  };
}

/** What a location share contains; sealed with the family key before upload. */
export interface SealedPosition {
  latitude: number;
  longitude: number;
  accuracy_m: number | null;
  place: string | null;
}

/** Approximate sharing rounds to about 1 km on the phone, before encryption. */
export function shareablePosition(
  coords: { latitude: number; longitude: number; accuracy: number | null },
  precise: boolean,
  place: string | null,
): SealedPosition {
  if (precise) return { latitude: coords.latitude, longitude: coords.longitude, accuracy_m: coords.accuracy ?? null, place };
  return {
    latitude: Math.round(coords.latitude * 100) / 100,
    longitude: Math.round(coords.longitude * 100) / 100,
    accuracy_m: Math.max(coords.accuracy ?? 0, 1000),
    // An approximate share keeps the street-level name on the phone too.
    place: place?.split(', ').slice(-1)[0] ?? null,
  };
}
