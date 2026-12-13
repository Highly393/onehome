import { router, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';

import { demoHub } from '@/features/hub/demo-data';
import { HubView, useNow } from '@/features/hub/hub-view';
import { skyPhase } from '@/features/home/day-context';
import type { WeatherEffect } from '@/theme/ambient';

const EFFECTS: WeatherEffect[] = ['clear', 'rain', 'storm', 'snow', 'heat', 'fog', 'humid', 'none'];
const PHASES = ['dawn', 'day', 'dusk', 'night'] as const;

/**
 * A public preview of the Family Hub with a made-up family, so anyone can see
 * the wall screen without an account. Add ?weather=rain or ?time=night to try
 * other skies.
 */
export default function HubDemo() {
  const now = useNow();
  const params = useLocalSearchParams<{ weather?: string; time?: string }>();
  const effect = (EFFECTS as string[]).includes(params.weather ?? '') ? (params.weather as WeatherEffect) : 'clear';
  const phase = (PHASES as readonly string[]).includes(params.time ?? '') ? (params.time as (typeof PHASES)[number]) : skyPhase(now);
  const data = useMemo(() => demoHub(now, phase, effect), [now, phase, effect]);
  return <HubView data={data} demo onClose={() => (router.canGoBack() ? router.back() : router.replace('/'))} />;
}
