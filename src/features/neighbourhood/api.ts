import AsyncStorage from '@react-native-async-storage/async-storage';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Platform } from 'react-native';

import { useAuth } from '@/features/auth/auth-provider';
import { locationAccess, precisePosition, requestLocationAccess } from '@/features/weather/device-location';

import { homeCandidates, metresFrom, OVERPASS_URL, overpassQuery, parseNeighbourhood, roughCentre, type HomeKind, type Neighbourhood, type Point } from './geo';

/**
 * Kept on this device only, never in the household's data. One per account, so it
 * survives signing out and no other account is shown it.
 */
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

const keyFor = (userId: string) => `${NEIGHBOURHOOD_KEY}.${userId}`;

export async function forgetNeighbourhood(userId: string): Promise<void> {
  await AsyncStorage.removeItem(keyFor(userId));
}

export async function loadNeighbourhood(userId: string): Promise<SavedNeighbourhood | null> {
  try {
    let text = await AsyncStorage.getItem(keyFor(userId));
    if (!text) {
      // Saved before pictures had an owner. Sign-out removed it then, so it is this account's.
      text = await AsyncStorage.getItem(NEIGHBOURHOOD_KEY);
      if (text) {
        await AsyncStorage.setItem(keyFor(userId), text);
        await AsyncStorage.removeItem(NEIGHBOURHOOD_KEY);
      }
    }
    const saved = JSON.parse(text ?? 'null') as SavedNeighbourhood | null;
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
  if (here.accuracy > GOOD_ENOUGH_M) {
    throw new Error(
      Platform.OS === 'web'
        ? 'This browser only knows roughly where you are, so it can’t find your house. Computers often can’t; try on your phone.'
        : 'Your location is too rough to find your house. Turn on Precise Location and try by a window.',
    );
  }
  const centre = roughCentre(here);
  // Only the rounded middle of the area is sent.
  const headers: Record<string, string> = { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' };
  // The map service wants to know who is asking. A browser says so itself (its Referer), and a
  // User-Agent set by the page makes Safari ask permission first, which the service refuses.
  if (Platform.OS !== 'web') headers['User-Agent'] = 'OneHome family organiser';
  const res = await fetch(OVERPASS_URL, { method: 'POST', headers, body: `data=${encodeURIComponent(overpassQuery(centre))}` }).catch(() => {
    throw new Error('Couldn’t reach the map service. Check your connection and try again.');
  });
  if (!res.ok) throw new Error('The map service is busy. Try again in a minute.');
  const data = parseNeighbourhood(await res.json(), centre);
  const at = metresFrom(centre, here);
  const candidates = homeCandidates(data.buildings, at);
  if (!candidates.length) throw new Error('OpenStreetMap has no buildings drawn where you are yet, so the usual picture stays.');
  return { ...data, candidates, pick: 0, at };
}

export function useNeighbourhood() {
  const userId = useAuth().session?.user.id;
  return useQuery({ queryKey: ['neighbourhood', userId], queryFn: () => loadNeighbourhood(userId!), enabled: !!userId, staleTime: Infinity });
}

export function useNeighbourhoodActions() {
  const qc = useQueryClient();
  const userId = useAuth().session?.user.id;
  const keep = async (next: SavedNeighbourhood | null) => {
    if (!userId) return;
    if (next) await AsyncStorage.setItem(keyFor(userId), JSON.stringify(next));
    else await forgetNeighbourhood(userId);
    qc.setQueryData(['neighbourhood', userId], next);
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
