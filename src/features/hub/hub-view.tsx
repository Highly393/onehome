import { Stack } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { Platform, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';

import { Avatar, DotField, Icon, Wash, type IconName } from '@/components/ui';
import { greetingFor, skyGradients, type SkyPhase } from '@/features/home/day-context';
import { weatherGradients, type WeatherEffect } from '@/theme/ambient';
import { WeatherEffects } from '@/features/weather/weather-effects';
import { fonts } from '@/theme/fonts';

import { hubColumns, wallScale, type ChoreColumn, type Standing } from './hub-data';

export interface HubAgendaItem {
  key: string;
  color: string;
  start: Date;
  end: Date;
  allDay: boolean;
  title: string;
  location?: string | null;
}

export interface HubData {
  householdName: string;
  firstName?: string;
  now: Date;
  phase: SkyPhase;
  effect: WeatherEffect;
  agendaToday: HubAgendaItem[];
  agendaLater: HubAgendaItem[];
  agendaLoading?: boolean;
  chores: ChoreColumn[];
  choresLoading?: boolean;
  progress: { label: string; fraction: number };
  standings: Standing[];
  weather?: { temp: number; label: string; icon: IconName; place?: string; hi?: number; lo?: number; hint?: string };
  dinner?: { name?: string; vote?: string };
  shopping: number;
  announcement?: { title: string; body?: string; important?: boolean };
}

const INK = '#FFFFFF';
const SOFT = 'rgba(255,255,255,0.72)';
const GLASS = 'rgba(255,255,255,0.13)';
const EDGE = 'rgba(255,255,255,0.22)';

export function useNow(everyMs = 1000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), everyMs);
    return () => clearInterval(id);
  }, [everyMs]);
  return now;
}

/** Keeps the screen awake while the hub is open, where the browser allows it. */
export function useKeepAwake() {
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    type Lock = { release: () => Promise<void> };
    let lock: Lock | null = null;
    let cancelled = false;
    const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<Lock> } };
    const grab = () => {
      if (cancelled || document.visibilityState !== 'visible') return;
      nav.wakeLock?.request('screen').then((l) => (lock = l)).catch(() => undefined);
    };
    grab();
    document.addEventListener('visibilitychange', grab);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', grab);
      lock?.release().catch(() => undefined);
    };
  }, []);
}

export function HubView({ data, onClose, demo }: { data: HubData; onClose: () => void; demo?: boolean }) {
  const { width, height } = useWindowDimensions();
  const u = wallScale(width, height);
  const cols = hubColumns(width);
  const { now, phase, effect } = data;
  const sky = { ...skyGradients[phase], ...weatherGradients[effect]?.[phase === 'night' ? 'night' : 'day'] };

  const clock = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
  const date = now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
  const w = data.weather;

  const toggleFullscreen = () => {
    if (Platform.OS !== 'web') return;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => undefined);
    else document.documentElement.requestFullscreen().catch(() => undefined);
  };

  const panel = { backgroundColor: GLASS, borderColor: EDGE, borderWidth: 1, borderRadius: 28 * u, padding: 24 * u, gap: 14 * u, borderCurve: 'continuous' as const };
  const label = { color: SOFT, fontFamily: fonts.semibold, fontSize: 15 * u, letterSpacing: 0.4 };

  const a = data.announcement;
  const flex = cols === 1 ? undefined : 1;
  const left = (
    <View style={{ gap: 18 * u, flex }}>
      <View style={{ gap: 4 * u }}>
        <Text accessibilityRole="header" style={{ color: INK, fontFamily: fonts.dot, fontSize: 150 * u, lineHeight: 150 * u, letterSpacing: -2 }}>
          {clock}
        </Text>
        <Text style={{ color: SOFT, fontFamily: fonts.medium, fontSize: 26 * u }}>{date}</Text>
        <Text style={{ color: INK, fontFamily: fonts.semibold, fontSize: 22 * u, marginTop: 6 * u }}>
          {greetingFor(now)}, {data.householdName}
        </Text>
      </View>

      <View style={panel}>
        <Text style={label}>OUTSIDE</Text>
        {w ? (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 18 * u }}>
              <Icon name={w.icon} size={64 * u} color={INK} />
              <Text style={{ color: INK, fontFamily: fonts.dot, fontSize: 96 * u, lineHeight: 96 * u }}>{w.temp}°</Text>
              <View style={{ flex: 1 }}>
                <Text style={{ color: INK, fontFamily: fonts.semibold, fontSize: 24 * u }}>{w.label}</Text>
                <Text style={{ color: SOFT, fontFamily: fonts.regular, fontSize: 18 * u }}>
                  {w.place}
                  {w.hi !== undefined && w.lo !== undefined ? ` · H ${w.hi}° L ${w.lo}°` : ''}
                </Text>
              </View>
            </View>
            {w.hint ? <Text style={{ color: INK, fontFamily: fonts.regular, fontSize: 19 * u, lineHeight: 27 * u }}>{w.hint}</Text> : null}
          </>
        ) : (
          <Text style={{ color: SOFT, fontFamily: fonts.regular, fontSize: 19 * u }}>Weather will show here once it loads.</Text>
        )}
      </View>

      <View style={panel}>
        <Text style={label}>DINNER TONIGHT</Text>
        <Text style={{ color: INK, fontFamily: fonts.semibold, fontSize: 30 * u, lineHeight: 38 * u }}>{data.dinner?.name ?? (data.dinner?.vote ? 'Still deciding' : 'Not planned yet')}</Text>
        {data.dinner?.vote ? <Text style={{ color: SOFT, fontFamily: fonts.regular, fontSize: 18 * u }}>{data.dinner.vote}</Text> : null}
        <Text style={{ color: SOFT, fontFamily: fonts.regular, fontSize: 18 * u }}>
          {data.shopping} {data.shopping === 1 ? 'item' : 'items'} on the shopping lists
        </Text>
      </View>
    </View>
  );

  const middle = (
    <View style={[panel, { flex }]}>
      <Text style={label}>TODAY</Text>
      {data.agendaToday.length === 0 && !data.agendaLoading ? <Text style={{ color: SOFT, fontFamily: fonts.regular, fontSize: 22 * u }}>Nothing on the calendar. Enjoy the calm.</Text> : null}
      {data.agendaToday.map((o) => {
        const live = !o.allDay && o.start <= now && o.end > now;
        return <AgendaRow key={o.key} u={u} color={o.color} time={o.allDay ? 'All day' : fmtTime(o.start)} title={o.title} sub={o.location} live={live} />;
      })}
      {data.agendaLater.length ? <Text style={[label, { marginTop: 10 * u }]}>COMING UP</Text> : null}
      {data.agendaLater.map((o) => (
        <AgendaRow key={o.key} u={u} color={o.color} time={o.start.toLocaleDateString(undefined, { weekday: 'short' })} title={o.title} sub={o.allDay ? 'All day' : fmtTime(o.start)} />
      ))}
    </View>
  );

  const right = (
    <View style={{ gap: 18 * u, flex }}>
      <View style={panel}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={label}>CHORES</Text>
          <Text style={{ color: INK, fontFamily: fonts.semibold, fontSize: 17 * u }}>{data.progress.label}</Text>
        </View>
        <View style={{ height: 10 * u, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.18)', overflow: 'hidden' }}>
          <View style={{ height: '100%', width: `${Math.round(data.progress.fraction * 100)}%`, backgroundColor: '#7BE0B5' }} />
        </View>
        {data.chores.length === 0 && !data.choresLoading ? <Text style={{ color: SOFT, fontFamily: fonts.regular, fontSize: 21 * u }}>No chores waiting.</Text> : null}
        {data.chores.slice(0, 5).map((c) => (
          <View key={c.userId ?? 'anyone'} style={{ flexDirection: 'row', gap: 14 * u, alignItems: 'flex-start' }}>
            {c.userId ? (
              <Avatar name={c.name} color={c.color} size={44 * u} />
            ) : (
              <View style={{ width: 44 * u, height: 44 * u, borderRadius: 22 * u, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="people" size={22 * u} color={INK} />
              </View>
            )}
            <View style={{ flex: 1, gap: 2 * u }}>
              <Text style={{ color: INK, fontFamily: fonts.semibold, fontSize: 20 * u }}>
                {c.name}
                <Text style={{ color: c.overdue ? '#FFB4A8' : SOFT, fontFamily: fonts.regular }}>{`  ${c.tasks.length} to do${c.overdue ? `, ${c.overdue} late` : ''}`}</Text>
              </Text>
              {c.tasks.slice(0, 3).map((t) => (
                <Text key={t.id} numberOfLines={1} style={{ color: SOFT, fontFamily: fonts.regular, fontSize: 17 * u }}>
                  {t.title}
                  {t.points ? `  ★${t.points}` : ''}
                </Text>
              ))}
            </View>
          </View>
        ))}
      </View>

      <View style={panel}>
        <Text style={label}>STARS</Text>
        {data.standings.length === 0 ? <Text style={{ color: SOFT, fontFamily: fonts.regular, fontSize: 19 * u }}>Put stars on chores to start the family chart.</Text> : null}
        {data.standings.slice(0, 5).map((s) => (
          <View key={s.user_id} style={{ gap: 6 * u }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={{ color: INK, fontFamily: fonts.semibold, fontSize: 19 * u }}>{s.name}</Text>
              <Text style={{ color: INK, fontFamily: fonts.dot, fontSize: 28 * u, lineHeight: 28 * u }}>★ {s.balance}</Text>
            </View>
            <View style={{ height: 8 * u, borderRadius: 8, backgroundColor: 'rgba(255,255,255,0.18)', overflow: 'hidden' }}>
              <View style={{ height: '100%', width: `${Math.max(4, Math.round(s.share * 100))}%`, backgroundColor: s.color ?? '#FFC56E' }} />
            </View>
          </View>
        ))}
      </View>
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: sky.base }}>
      <Stack.Screen options={{ headerShown: false, title: 'Family Hub', animation: 'fade' }} />
      <Wash gradient={sky.gradient} />
      <DotField color="rgba(255,255,255,0.12)" pitch={11} dot={2} />
      <WeatherEffects effect={effect} variant="card" />

      <ScrollView contentContainerStyle={{ padding: 32 * u, paddingBottom: (a ? 110 : 40) * u, minHeight: height }} showsVerticalScrollIndicator={false}>
        {demo ? (
          <Text style={{ color: SOFT, fontFamily: fonts.medium, fontSize: 15 * u, marginBottom: 14 * u, marginRight: 120 * u }}>Sample family, so you can see how the hub looks. Yours shows your own home.</Text>
        ) : null}
        <View style={{ flexDirection: cols === 1 ? 'column' : 'row', gap: 22 * u, alignItems: 'stretch' }}>
          {left}
          {middle}
          {cols === 3 ? right : null}
        </View>
        {cols !== 3 ? <View style={{ marginTop: 22 * u }}>{right}</View> : null}
      </ScrollView>

      {a ? (
        <View
          pointerEvents="none"
          style={{ position: 'absolute', left: 32 * u, right: 32 * u, bottom: 24 * u, flexDirection: 'row', alignItems: 'center', gap: 14 * u, backgroundColor: 'rgba(0,0,0,0.38)', borderRadius: 22 * u, paddingVertical: 14 * u, paddingHorizontal: 22 * u }}>
          <Icon name={a.important ? 'alert-circle' : 'megaphone'} size={26 * u} color={a.important ? '#FFD479' : INK} />
          <Text numberOfLines={1} style={{ color: INK, fontFamily: fonts.semibold, fontSize: 20 * u, flex: 1 }}>
            {a.title}
            <Text style={{ color: SOFT, fontFamily: fonts.regular }}>{a.body ? `   ${a.body}` : ''}</Text>
          </Text>
        </View>
      ) : null}

      <View style={{ position: 'absolute', top: 18 * u, right: 22 * u, flexDirection: 'row', gap: 10 * u }}>
        {Platform.OS === 'web' ? <RoundButton u={u} label="Full screen" icon="expand" onPress={toggleFullscreen} /> : null}
        <RoundButton u={u} label="Close the hub" icon="close" onPress={onClose} />
      </View>
    </View>
  );
}

const fmtTime = (d: Date) => d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

function AgendaRow({ u, color, time, title, sub, live }: { u: number; color: string; time: string; title: string; sub?: string | null; live?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', gap: 16 * u, alignItems: 'center' }}>
      <Text style={{ width: 92 * u, color: live ? '#7BE0B5' : INK, fontFamily: fonts.semibold, fontSize: 20 * u, fontVariant: ['tabular-nums'] }}>{time}</Text>
      <View style={{ width: 6 * u, alignSelf: 'stretch', minHeight: 40 * u, borderRadius: 4, backgroundColor: color }} />
      <View style={{ flex: 1 }}>
        <Text numberOfLines={1} style={{ color: INK, fontFamily: fonts.semibold, fontSize: 24 * u }}>
          {title}
        </Text>
        {sub ? (
          <Text numberOfLines={1} style={{ color: SOFT, fontFamily: fonts.regular, fontSize: 17 * u }}>
            {live ? 'Happening now · ' : ''}
            {sub}
          </Text>
        ) : live ? (
          <Text style={{ color: '#7BE0B5', fontFamily: fonts.regular, fontSize: 17 * u }}>Happening now</Text>
        ) : null}
      </View>
    </View>
  );
}

function RoundButton({ u, label, icon, onPress }: { u: number; label: string; icon: 'expand' | 'close'; onPress: () => void }): ReactNode {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({ width: 48 * u, height: 48 * u, borderRadius: 24 * u, backgroundColor: pressed ? 'rgba(0,0,0,0.5)' : 'rgba(0,0,0,0.3)', alignItems: 'center', justifyContent: 'center' })}>
      <Icon name={icon} size={22 * u} color={INK} />
    </Pressable>
  );
}
