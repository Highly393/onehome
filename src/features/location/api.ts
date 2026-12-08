import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Location from 'expo-location';
import { useEffect, useRef } from 'react';
import { AppState, Platform } from 'react-native';

import { keysReady, openJson, sealJson } from '@/lib/e2ee/keyring';
import { unwrap } from '@/lib/errors';
import type { MemberLocation } from '@/lib/models';
import { supabase } from '@/lib/supabase';

import { placeLabel, shareablePosition, type SealedPosition } from './format';

const key = (householdId: string) => ['locations', householdId];

/** Everyone in the household who is sharing. RLS hides it from outsiders and helpers. */
export function useFamilyLocations(householdId: string) {
  const qc = useQueryClient();
  useEffect(() => {
    const channel = supabase
      .channel(`locations:${householdId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'member_locations', filter: `household_id=eq.${householdId}` }, () =>
        qc.invalidateQueries({ queryKey: key(householdId) }),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [householdId, qc]);

  return useLocationsQuery(householdId, 60_000);
}

function useLocationsQuery(householdId: string, refetchInterval?: number) {
  return useQuery({
    queryKey: key(householdId),
    queryFn: async () => {
      await keysReady(householdId);
      const rows = unwrap(
        await supabase.from('member_locations').select('*').eq('household_id', householdId).order('updated_at', { ascending: false }),
      ) as MemberLocation[];
      // Coordinates travel sealed; anything we can't open isn't shown.
      return rows.flatMap((r) => {
        const pos = r.sealed ? openJson<SealedPosition>(LOCATION_CTX, r.sealed, householdId) : null;
        return pos ? [{ ...r, ...pos }] : [];
      });
    },
    refetchInterval,
  });
}

export class LocationPermissionDenied extends Error {
  constructor(message = 'Location access is off for OneHome. You can turn it on in Settings.') {
    super(message);
  }
}

const isWeb = Platform.OS === 'web';
const isAppleBrowser = isWeb && typeof navigator !== 'undefined' && /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent);

/**
 * In a browser, ask navigator.geolocation directly. expo-location's web
 * version first queries navigator.permissions, which Safari on iPhone often
 * reports wrongly or not at all, and its errors are raw browser codes, so
 * sharing failed on phones with an unhelpful message.
 */
function readWebPosition(): Promise<Location.LocationObject> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('This browser can’t share your location. Try the OneHome app, or Safari or Chrome.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (p) =>
        resolve({
          timestamp: p.timestamp,
          coords: {
            latitude: p.coords.latitude,
            longitude: p.coords.longitude,
            altitude: p.coords.altitude,
            accuracy: p.coords.accuracy,
            altitudeAccuracy: p.coords.altitudeAccuracy,
            heading: p.coords.heading,
            speed: p.coords.speed,
          },
        }),
      (e) => {
        if (e.code === e.PERMISSION_DENIED) {
          reject(
            new LocationPermissionDenied(
              isAppleBrowser
                ? 'Your browser isn’t allowed to share your location. On iPhone: Settings > Privacy & Security > Location Services > Safari Websites > While Using the App, then tap “aA” in the address bar > Website Settings > Location > Allow.'
                : 'Your browser isn’t allowed to share your location. Click the location or lock icon in the address bar, allow location for this site, then try again.',
            ),
          );
        } else if (e.code === e.TIMEOUT) {
          reject(new Error('Finding your location took too long. Check that Location Services are on and try again.'));
        } else {
          reject(new Error('Your location isn’t available right now. Check that Location Services are on and try again.'));
        }
      },
      { enableHighAccuracy: false, timeout: 20_000, maximumAge: 60_000 },
    );
  });
}

async function readPosition(ask: boolean) {
  if (isWeb) return readWebPosition();
  const perm = ask ? await Location.requestForegroundPermissionsAsync() : await Location.getForegroundPermissionsAsync();
  if (perm.status !== 'granted') throw new LocationPermissionDenied();
  return Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
}

const LOCATION_CTX = 'member_locations.sealed';

async function upsertPosition(householdId: string, userId: string, precise: boolean, pos: Location.LocationObject) {
  let place: string | null = null;
  // Browsers have no place-name lookup; the map still shows the dot.
  if (!isWeb) {
    try {
      const [g] = await Location.reverseGeocodeAsync({ latitude: pos.coords.latitude, longitude: pos.coords.longitude });
      place = placeLabel(g);
    } catch {
      // The place name is a nice-to-have.
    }
  }
  unwrap(
    await supabase
      .from('member_locations')
      .upsert({
        household_id: householdId,
        user_id: userId,
        latitude: 0,
        longitude: 0,
        precise,
        sealed: sealJson(LOCATION_CTX, shareablePosition(pos.coords, precise, place), householdId),
      })
      .select('user_id'),
  );
}

export function useLocationSharing(householdId: string, userId: string) {
  const qc = useQueryClient();
  const done = () => qc.invalidateQueries({ queryKey: key(householdId) });
  const share = useMutation({
    mutationFn: async (precise: boolean) => upsertPosition(householdId, userId, precise, await readPosition(true)),
    onSuccess: done,
  });
  const stop = useMutation({
    mutationFn: async () => unwrap(await supabase.from('member_locations').delete().eq('household_id', householdId).eq('user_id', userId).select('user_id')),
    onSuccess: done,
  });
  return { share, stop };
}

/**
 * While sharing is on and the app is open, keep your dot fresh: on launch,
 * when the app comes back to the front, and as you move. It never asks for
 * permission by itself and never runs in the background.
 */
export function useLocationHeartbeat(householdId: string, userId: string) {
  const locations = useLocationsQuery(householdId);
  const mine = locations.data?.find((l) => l.user_id === userId);
  const sharing = !!mine;
  const precise = mine?.precise ?? true;
  const last = useRef(0);

  useEffect(() => {
    if (!sharing) return;
    let sub: Location.LocationSubscription | null = null;
    let cancelled = false;
    const send = async (pos?: Location.LocationObject) => {
      if (Date.now() - last.current < 60_000) return;
      last.current = Date.now();
      try {
        await upsertPosition(householdId, userId, precise, pos ?? (await readPosition(false)));
      } catch {
        // Permission was withdrawn or there is no signal; try again later.
      }
    };
    const start = async () => {
      if (isWeb) {
        // Never pop up a permission prompt by itself: only refresh once it's allowed.
        const state = await navigator.permissions?.query({ name: 'geolocation' }).then((p) => p.state).catch(() => 'unknown');
        if (state === 'denied' || state === 'prompt' || cancelled) return;
        // Browsers don't keep watching reliably in the background; refresh on
        // open, when the tab comes back, and every few minutes while it's open.
        send();
        const timer = setInterval(() => send(), 120_000);
        sub = { remove: () => clearInterval(timer) } as Location.LocationSubscription;
        return;
      }
      const perm = await Location.getForegroundPermissionsAsync();
      if (perm.status !== 'granted' || cancelled) return;
      send();
      sub = await Location.watchPositionAsync({ accuracy: Location.Accuracy.Balanced, distanceInterval: 150, timeInterval: 120_000 }, (pos) => send(pos));
      if (cancelled) sub.remove();
    };
    start().catch(() => undefined);
    const app = AppState.addEventListener('change', (s) => s === 'active' && send());
    return () => {
      cancelled = true;
      sub?.remove();
      app.remove();
    };
  }, [sharing, precise, householdId, userId]);
}
