import AsyncStorage from '@react-native-async-storage/async-storage';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { locationAccess, precisePosition, requestLocationAccess } from '@/features/weather/device-location';

import { homeCandidates, metresFrom, OVERPASS_URL, overpassQuery, parseNeighbourhood, roughCentre, type HomeKind, type Neighbourhood, type Point } from './geo';

/** Kept on this device only: never in the household's data, and removed on sign-out. */
export const NEIGHBOURHOOD_KEY = 'onehome.neighbourhood.v1';

export interface SavedNeighbourhood extends Neighbourhood {
  /** Buildings that could be home, nearest first. */
  candidates: number[];
  /** Which of them is home. */
  pick: number;
  /** What the person says their home is. Unset: go by the map. */
  style?: HomeKind;
  /** Where the phone stood at set-up, in metres. Missing on older pictures. */
  at?: Point;
}

/** A position worse than this can't tell one house from the next. */
const GOOD_ENOUGH_M = 80;

export async function loadNeighbourhood(): Promise<SavedNeighbourhood | null> {
  try {
    const saved = JSON.parse((await AsyncStorage.getItem(NEIGHBOURHOOD_KEY)) ?? 'null') as SavedNeighbourhood | null;
    return saved?.buildings?.length && saved.candidates?.length ? saved : null;
  } catch {
    return null;
  }
}

/** Fetches the streets around the phone, assuming it is at home now. */
export async function buildNeighbourhood(): Promise<SavedNeighbourhood> {
  if ((await locationAccess()) !== 'granted' && !(await requestLocationAccess())) {
    throw new Error('Allow location for OneHome, then try again.');
  }
  const here = await precisePosition();
  if (!here) throw new Error('Couldn’t find where you are. Check that location is on, then try again.');
  if (here.accuracy > GOOD_ENOUGH_M) throw new Error('Your location is too rough to find your house. Turn on Precise Location and try by a window.');
  const centre = roughCentre(here);
  // Only the rounded middle of the area is sent.
  const res = await fetch(OVERPASS_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json', 'User-Agent': 'OneHome family organiser' },
    body: `data=${encodeURIComponent(overpassQuery(centre))}`,
  });
  if (!res.ok) throw new Error('The map service is busy. Try again in a minute.');
  const data = parseNeighbourhood(await res.json(), centre);
  const at = metresFrom(centre, here);
  const candidates = homeCandidates(data.buildings, at);
  if (!candidates.length) throw new Error('OpenStreetMap has no buildings drawn where you are yet, so the usual picture stays.');
  return { ...data, candidates, pick: 0, at };
}

export function useNeighbourhood() {
  return useQuery({ queryKey: ['neighbourhood'], queryFn: loadNeighbourhood, staleTime: Infinity });
}

export function useNeighbourhoodActions() {
  const qc = useQueryClient();
  const keep = async (next: SavedNeighbourhood | null) => {
    if (next) await AsyncStorage.setItem(NEIGHBOURHOOD_KEY, JSON.stringify(next));
    else await AsyncStorage.removeItem(NEIGHBOURHOOD_KEY);
    qc.setQueryData(['neighbourhood'], next);
    qc.invalidateQueries({ queryKey: ['location-access'] });
  };
  return {
    setStyle: useMutation({ mutationFn: ({ saved, style }: { saved: SavedNeighbourhood; style?: HomeKind }) => keep({ ...saved, style }) }),
    turnOn: useMutation({ mutationFn: async () => keep(await buildNeighbourhood()) }),
    turnOff: useMutation({ mutationFn: () => keep(null) }),
    chooseHouse: useMutation({
      mutationFn: ({ saved, index }: { saved: SavedNeighbourhood; index: number }) =>
        keep({ ...saved, candidates: [index, ...saved.candidates.filter((i) => i !== index)], pick: 0 }),
    }),
  };
}
