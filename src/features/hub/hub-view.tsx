import { useKeepAwake as useScreenAwake } from 'expo-keep-awake';
import { Stack, useIsFocused } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState, type ReactNode } from 'react';
import { Platform, Pressable, ScrollView, Text, View, useWindowDimensions, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DotField, DotMatrix, Icon, LiveDot, Wash, initials, type IconName } from '@/components/ui';
import { countdown, greetingFor, skyGradients, type SkyPhase } from '@/features/home/day-context';
import { WeatherEffects } from '@/features/weather/weather-effects';
import { weatherGradients, type WeatherEffect } from '@/theme/ambient';
import { fonts } from '@/theme/fonts';

import { canFullscreen, clockText, dayDots, hubLayout, hubScale, rowsThatFit, usesHour12, type DaySpan, type HubLayout, type PersonRow } from './hub-data';

export interface HubAgendaItem {
  key: string;
  color: string;
  start: Date;
  end: Date;
  allDay: boolean;
  title: string;
  location?: string | null;
}

/** Where a tap on a panel can go. */
export type HubPlace = 'calendar' | 'tasks' | 'meals' | 'weather' | 'announcements';

export interface HubData {
  householdName: string;
  now: Date;
  phase: SkyPhase;
  effect: WeatherEffect;
  /** Every timed event today, finished ones too, for the day line. */
  daySpans: DaySpan[];
  agendaToday: HubAgendaItem[];
  agendaLater: HubAgendaItem[];
  agendaLoading?: boolean;
  people: PersonRow[];
  peopleLoading?: boolean;
  progress: { label: string; fraction: number };
  weather?: { temp: number; label: string; icon: IconName; place?: string; hi?: number; lo?: number; hint?: string };
  dinner?: { name?: string; vote?: string };
  shopping: number;
  announcement?: { title: string; body?: string; important?: boolean };
}

const INK = '#FFFFFF';
const SOFT = 'rgba(255,255,255,0.78)';
const FAINT = 'rgba(255,255,255,0.34)';
const PANEL = 'rgba(6,12,36,0.36)';
const PANEL_PRESSED = 'rgba(6,12,36,0.52)';
const LIVE = '#8DF0C6';
const LATE = '#FFC0B5';
const STAR = '#FFD27A';

/** Ticks when the minute changes, which is all the hub shows. */
export function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow((prev) => (Math.floor(Date.now() / 60_000) === Math.floor(prev.getTime() / 60_000) ? prev : new Date())), 1000);
    return () => clearInterval(id);
  }, []);
  return now;
}

function KeepAwake() {
  useScreenAwake('family-hub', { suppressDeactivateWarnings: true });
  return null;
}

interface Look {
  layout: HubLayout;
  u: number;
  /** Fixed pages must fit the screen, so their text doesn't follow the phone's text size. */
  maxFont: number;
  pad: number;
  gap: number;
}

type Turn = 'default' | 'landscape' | 'portrait_up';

export function HubView({ data, onClose, onOpen, demo }: { data: HubData; onClose: () => void; onOpen?: (place: HubPlace) => void; demo?: boolean }) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const [hour12] = useState(usesHour12);
  // "default" follows the phone as it turns. The button insists, for phones with rotation locked.
  const [turn, setTurn] = useState<Turn>('default');

  const layout = hubLayout(width, height);
  const u = hubScale(layout, width, height);
  const look: Look = {
    layout,
    u,
    maxFont: layout === 'phone' ? 1.3 : 1,
    pad: (layout === 'phone' ? 20 : layout === 'shelf' ? 16 : 32) * u,
    gap: (layout === 'phone' ? 12 : layout === 'shelf' ? 12 : 20) * u,
  };
  const edge = {
    paddingTop: Math.max(insets.top + 6, look.pad),
    paddingBottom: Math.max(insets.bottom, look.pad),
    paddingLeft: Math.max(insets.left, look.pad),
    paddingRight: Math.max(insets.right, look.pad),
  };
  const inner = width - edge.paddingLeft - edge.paddingRight;

  const { now, phase, effect } = data;
  const night = phase === 'night';
  const sky = { ...skyGradients[phase], ...weatherGradients[effect]?.[night ? 'night' : 'day'] };
  const open = (place: HubPlace) => (onOpen ? () => onOpen(place) : undefined);

  const toggleFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => undefined);
    else document.documentElement.requestFullscreen().catch(() => undefined);
  };
  const sideways = width > height;
  const buttons = (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      {Platform.OS !== 'web' ? (
        <RoundButton label={sideways ? 'Turn upright' : 'Turn sideways'} icon={sideways ? 'phone-portrait-outline' : 'phone-landscape-outline'} onPress={() => setTurn(sideways ? 'portrait_up' : 'landscape')} />
      ) : canFullscreen(typeof document === 'undefined' ? undefined : document) ? (
        <RoundButton label="Full screen" icon="expand" onPress={toggleFullscreen} />
      ) : null}
      <RoundButton label="Close the hub" icon="close" onPress={onClose} />
    </View>
  );

  const clock = (w: number) => <Clock now={now} hour12={hour12} width={w} />;
  const line = <DayLine look={look} spans={data.daySpans} now={now} hour12={hour12} />;
  const today = (extra?: { withLater?: boolean; style?: ViewStyle }) => <TodayPanel look={look} data={data} withLater={extra?.withLater ?? true} onPress={open('calendar')} style={extra?.style} />;
  const family = (style?: ViewStyle) => <FamilyPanel look={look} data={data} onPress={open('tasks')} style={style} />;
  const dinner = (style?: ViewStyle) => <DinnerPanel look={look} data={data} onPress={open('meals')} style={style} />;
  const notice = data.announcement ? <Notice look={look} item={data.announcement} onPress={open('announcements')} /> : null;
  const sample = demo ? <T look={look} size={13} soft>Sample family. Yours shows your own home.</T> : null;

  let page: ReactNode;
  if (layout === 'phone') {
    page = (
      <ScrollView contentContainerStyle={{ ...edge, gap: look.gap }} showsVerticalScrollIndicator={false}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1 }}>
            <T look={look} size={17} weight="semibold" lines={1} header>{`${greetingFor(now)}, ${data.householdName}`}</T>
            <T look={look} size={15} soft lines={1}>{longDate(now)}</T>
          </View>
          {buttons}
        </View>
        <View style={{ marginTop: 14 * u, marginBottom: 4 * u }}>{clock(inner)}</View>
        <WeatherLine look={look} data={data} hint onPress={open('weather')} />
        <View style={{ marginVertical: 8 * u }}>{line}</View>
        {notice}
        {today()}
        {dinner()}
        {family()}
        {sample}
      </ScrollView>
    );
  } else if (layout === 'shelf') {
    const left = Math.round(inner * 0.37);
    page = (
      <View style={{ flex: 1, ...edge, gap: look.gap }}>
        <View style={{ flex: 1, flexDirection: 'row', gap: look.gap * 1.4 }}>
          <View style={{ width: left, justifyContent: 'space-between' }}>
            <View style={{ gap: 10 * u }}>
              {clock(left)}
              <T look={look} size={17} weight="semibold" lines={1} header>{longDate(now)}</T>
            </View>
            <WeatherLine look={look} data={data} onPress={open('weather')} />
            {notice ?? dinner()}
          </View>
          {today({ style: { flex: 1 } })}
          {family({ flex: 1 })}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 * u }}>
          <View style={{ flex: 1 }}>{line}</View>
          {buttons}
        </View>
      </View>
    );
  } else {
    const wall = layout === 'wall';
    page = (
      <View style={{ flex: 1, ...edge, gap: look.gap }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 32 * u }}>
          <View style={{ gap: 14 * u }}>
            {clock((wall ? 370 : 360) * u)}
            <T look={look} size={22} weight="semibold" lines={1} header>{longDate(now)}</T>
          </View>
          <View style={{ flex: 1, alignItems: 'flex-end', justifyContent: 'space-between', gap: 12 * u }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 * u, maxWidth: '100%' }}>
              <T look={look} size={18} soft lines={1} style={{ flexShrink: 1 }}>{`${greetingFor(now)}, ${data.householdName}`}</T>
              {buttons}
            </View>
            <WeatherLine look={look} data={data} hint={wall} end onPress={open('weather')} />
          </View>
        </View>
        {line}
        {wall ? (
          <View style={{ flex: 1, flexDirection: 'row', gap: look.gap }}>
            {today({ withLater: false, style: { flex: 1.15 } })}
            {family({ flex: 1.1 })}
            <View style={{ flex: 1, gap: look.gap }}>
              {dinner()}
              <LaterPanel look={look} data={data} onPress={open('calendar')} style={{ flex: 1 }} />
            </View>
          </View>
        ) : (
          <View style={{ flex: 1, flexDirection: 'row', gap: look.gap }}>
            {today({ style: { flex: 1 } })}
            <View style={{ flex: 1, gap: look.gap }}>
              {dinner()}
              {family({ flex: 1 })}
            </View>
          </View>
        )}
        {notice}
        {sample}
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: sky.base }}>
      <Stack.Screen options={{ headerShown: false, title: 'Family Hub', animation: 'fade', orientation: turn, autoHideHomeIndicator: layout === 'shelf' }} />
      {focused ? <StatusBar style="light" hidden={layout === 'shelf'} /> : null}
      {focused ? <KeepAwake /> : null}
      <Wash gradient={sky.gradient} />
      {/* Bright skies are deepened so white text stays readable on them. */}
      {night ? null : <Wash gradient="linear-gradient(180deg, rgba(8,16,48,0.46) 0%, rgba(8,16,48,0.34) 100%)" />}
      <DotField color="rgba(255,255,255,0.07)" pitch={11} dot={2} />
      <WeatherEffects effect={effect} variant={night && effect === 'clear' ? 'ambient' : 'card'} />
      {page}
    </View>
  );
}

const longDate = (d: Date) => d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
const shortTime = (d: Date) => d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

const LINE = 1.45;

function T({ look, size, weight = 'regular', soft, color, lines, header, style, children }: { look: Look; size: number; weight?: 'regular' | 'medium' | 'semibold'; soft?: boolean; color?: string; lines?: number; header?: boolean; style?: StyleProp<TextStyle>; children: ReactNode }) {
  const fontSize = size * look.u;
  return (
    <Text
      accessibilityRole={header ? 'header' : undefined}
      numberOfLines={lines}
      maxFontSizeMultiplier={look.maxFont}
      style={[{ color: color ?? (soft ? SOFT : INK), fontFamily: fonts[weight], fontSize, lineHeight: fontSize * LINE, fontVariant: ['tabular-nums'] }, style]}>
      {children}
    </Text>
  );
}

/** The time in lights: the same dots at every size, sized so "23:59" fills the width. */
function Clock({ now, hour12, width }: { now: Date; hour12: boolean; width: number }) {
  const pitch = width / 27;
  return <DotMatrix text={clockText(now, hour12)} dot={pitch * 0.84} gap={pitch * 0.16} color={INK} dimColor="rgba(255,255,255,0.09)" label={shortTime(now)} />;
}

/** Today in 48 dots, one for each half hour, coloured by what is on. */
function DayLine({ look, spans, now, hour12 }: { look: Look; spans: DaySpan[]; now: Date; hour12: boolean }) {
  const { u } = look;
  const dots = dayDots(spans, now);
  const size = (look.layout === 'phone' ? 5 : look.layout === 'shelf' ? 7 : 10) * u;
  const marks = hour12 ? ['12 AM', '6 AM', '12 PM', '6 PM'] : ['00', '06', '12', '18'];
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ gap: 5 * u }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', height: size * 2.6 }}>
        {dots.map((d, i) => (
          <View key={i} style={{ flex: 1, alignItems: 'center' }}>
            <View
              style={{
                width: size,
                height: d.now ? size * 2.6 : size,
                borderRadius: size / 2,
                backgroundColor: d.now ? INK : (d.color ?? FAINT),
                opacity: d.past ? 0.45 : 1,
              }}
            />
          </View>
        ))}
      </View>
      <View style={{ flexDirection: 'row' }}>
        {marks.map((m) => (
          <View key={m} style={{ flex: 1 }}>
            <T look={look} size={12} soft lines={1}>{m}</T>
          </View>
        ))}
      </View>
    </View>
  );
}

function Tap({ onPress, hint, style, children }: { onPress?: () => void; hint: string; style?: (pressed: boolean) => StyleProp<ViewStyle>; children: ReactNode }) {
  if (!onPress) return <View style={style?.(false)}>{children}</View>;
  return (
    <Pressable accessibilityRole="button" accessibilityHint={hint} onPress={onPress} style={({ pressed }) => style?.(pressed)}>
      {children}
    </Pressable>
  );
}

function Panel({ look, title, note, onPress, hint, style, children }: { look: Look; title: string; note?: string; onPress?: () => void; hint: string; style?: ViewStyle; children: ReactNode }) {
  const { u } = look;
  const pad = (look.layout === 'shelf' ? 14 : look.layout === 'phone' ? 18 : 22) * u;
  return (
    <Tap
      onPress={onPress}
      hint={hint}
      style={(pressed) => [{ backgroundColor: pressed ? PANEL_PRESSED : PANEL, borderRadius: 22 * u, borderCurve: 'continuous', padding: pad, gap: (look.layout === 'shelf' ? 8 : 12) * u, overflow: 'hidden' }, style]}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 * u }}>
        <T look={look} size={15} weight="semibold" soft lines={1}>{title}</T>
        {note ? <T look={look} size={14} soft lines={1} style={{ flexShrink: 1 }}>{note}</T> : null}
      </View>
      {children}
    </Tap>
  );
}

/** A list that scrolls with the page on a phone, and elsewhere shows what fits and says what doesn't. */
function Rows<I>({ look, items, row, max, render }: { look: Look; items: I[]; row: number; max: number; render: (item: I) => ReactNode }) {
  const [room, setRoom] = useState<number | null>(null);
  const { u } = look;
  const flows = look.layout === 'phone';
  const gap = (look.layout === 'phone' ? 14 : 8) * u;
  const more = 13 * LINE * u;
  const shown = flows ? Math.min(items.length, max) : room === null ? 0 : Math.min(max, rowsThatFit(room, row * u, gap, items.length, more));
  const hidden = items.length - shown;
  return (
    <View style={flows ? { gap } : { flex: 1, gap, overflow: 'hidden' }} onLayout={flows ? undefined : (e) => setRoom(e.nativeEvent.layout.height)}>
      {items.slice(0, shown).map(render)}
      {hidden > 0 && (flows || room !== null) ? <T look={look} size={13} soft lines={1}>{`+${hidden} more`}</T> : null}
    </View>
  );
}

function EventRow({ look, time, title, sub, color }: { look: Look; time: string; title: string; sub?: string | null; color: string }) {
  const { u, layout } = look;
  const shelf = layout === 'shelf';
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: (shelf ? 8 : 12) * u, minHeight: (shelf ? 24 : 46) * u }}>
      <View style={{ width: (shelf ? 7 : 9) * u, height: (shelf ? 7 : 9) * u, borderRadius: 9 * u, backgroundColor: color }} />
      <View style={{ flex: 1 }}>
        <T look={look} size={shelf ? 15 : 17} weight="medium" lines={1}>{title}</T>
        {sub && !shelf ? <T look={look} size={14} soft lines={1}>{sub}</T> : null}
      </View>
      <T look={look} size={shelf ? 13 : 15} soft lines={1}>{time}</T>
    </View>
  );
}

const weekday = (d: Date) => d.toLocaleDateString(undefined, { weekday: 'short' });

function TodayPanel({ look, data, withLater, onPress, style }: { look: Look; data: HubData; withLater: boolean; onPress?: () => void; style?: ViewStyle }) {
  const { now } = data;
  const { u, layout } = look;
  const shelf = layout === 'shelf';
  // What's on now, or what's next, gets the big line.
  const lead = data.agendaToday.find((o) => !o.allDay && o.end > now);
  const live = !!lead && lead.start <= now;
  const when = lead ? countdown(lead.start, lead.end, now) : null;
  const rest = data.agendaToday.filter((o) => o !== lead).map((o) => ({ ...o, time: o.allDay ? 'All day' : shortTime(o.start) }));
  const later = withLater ? data.agendaLater.map((o) => ({ ...o, time: weekday(o.start) })) : [];
  return (
    <Panel look={look} title={withLater ? 'Calendar' : 'Today'} onPress={onPress} hint="Opens the calendar" style={style}>
      {lead ? (
        <View style={{ gap: 2 * u }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 * u }}>
            {live ? <LiveDot color={LIVE} size={8 * u} /> : <View style={{ width: 8 * u, height: 8 * u, borderRadius: 8 * u, backgroundColor: lead.color }} />}
            <T look={look} size={shelf ? 14 : 16} weight="medium" color={live ? LIVE : INK} lines={1} style={{ flex: 1 }}>
              {live ? `Now, until ${shortTime(lead.end)}` : `${shortTime(lead.start)}${when ? `, ${when}` : ''}`}
            </T>
          </View>
          <T look={look} size={shelf ? 20 : 26} weight="semibold" lines={2} style={{ lineHeight: (shelf ? 20 : 26) * 1.3 * u }}>{lead.title}</T>
          {lead.location ? <T look={look} size={shelf ? 13 : 15} soft lines={1}>{lead.location}</T> : null}
        </View>
      ) : rest.length === 0 && !data.agendaLoading ? (
        <T look={look} size={shelf ? 20 : 24} weight="semibold" lines={2} style={{ lineHeight: (shelf ? 20 : 24) * 1.3 * u }}>Nothing on today</T>
      ) : null}
      {rest.length + later.length > 0 ? (
        <Rows look={look} items={[...rest, ...later]} row={shelf ? 24 : 46} max={layout === 'phone' ? 6 : 12} render={(o) => <EventRow key={o.key} look={look} color={o.color} time={o.time} title={o.title} sub={o.location} />} />
      ) : !lead && !data.agendaLoading ? (
        <T look={look} size={15} soft>{withLater ? 'The week ahead is clear too.' : 'Enjoy the calm.'}</T>
      ) : null}
    </Panel>
  );
}

function LaterPanel({ look, data, onPress, style }: { look: Look; data: HubData; onPress?: () => void; style?: ViewStyle }) {
  return (
    <Panel look={look} title="Coming up" onPress={onPress} hint="Opens the calendar" style={style}>
      {data.agendaLater.length === 0 && !data.agendaLoading ? <T look={look} size={17} soft>The week ahead is clear.</T> : null}
      <Rows look={look} items={data.agendaLater} row={46} max={12} render={(o) => <EventRow key={o.key} look={look} color={o.color} time={weekday(o.start)} title={o.title} sub={o.allDay ? 'All day' : shortTime(o.start)} />} />
    </Panel>
  );
}

function FamilyPanel({ look, data, onPress, style }: { look: Look; data: HubData; onPress?: () => void; style?: ViewStyle }) {
  const { u, layout } = look;
  const shelf = layout === 'shelf';
  return (
    <Panel look={look} title={shelf ? 'Chores' : 'Chores and stars'} note={shelf && data.progress.fraction === 1 ? undefined : data.progress.label} onPress={onPress} hint="Opens tasks" style={style}>
      <View style={{ height: 6 * u, borderRadius: 6 * u, backgroundColor: 'rgba(255,255,255,0.18)', overflow: 'hidden' }}>
        <View style={{ height: '100%', width: `${Math.round(data.progress.fraction * 100)}%`, borderRadius: 6 * u, backgroundColor: LIVE }} />
      </View>
      {data.peopleLoading ? null : (
        <Rows look={look} items={data.people} row={shelf ? 40 : 50} max={12} render={(p) => <PersonLine key={p.userId ?? 'anyone'} look={look} person={p} />} />
      )}
    </Panel>
  );
}

function PersonLine({ look, person: p }: { look: Look; person: PersonRow }) {
  const { u, layout } = look;
  const shelf = layout === 'shelf';
  const size = (shelf ? 30 : 42) * u;
  const next = p.tasks[0];
  const others = p.tasks.length - 1;
  const stars =
    p.stars === undefined ? null : (
      <View accessible accessibilityLabel={`${p.stars} stars`} style={{ flexDirection: 'row', alignItems: 'center', gap: 3 * u }}>
        <Icon name="star" size={(shelf ? 11 : 16) * u} color={STAR} />
        <T look={look} size={shelf ? 13 : 19} weight="semibold" style={shelf ? { lineHeight: 14 * 1.36 * u } : undefined}>{p.stars}</T>
      </View>
    );
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: (shelf ? 9 : 12) * u, minHeight: (shelf ? 40 : 50) * u }}>
      <View style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: p.userId ? (p.color ?? '#5B6B9A') : 'rgba(255,255,255,0.2)' }}>
        {p.userId ? <Text allowFontScaling={false} style={{ color: INK, fontFamily: fonts.semibold, fontSize: size * 0.4, lineHeight: size * 0.6 }}>{initials(p.name)}</Text> : <Icon name="people" size={size * 0.5} color={INK} />}
      </View>
      <View style={{ flex: 1 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 * u }}>
          <T look={look} size={shelf ? 14 : 17} weight="semibold" lines={1} style={{ flexShrink: 1, lineHeight: (shelf ? 14 : 17) * 1.36 * u }}>{p.name}</T>
          {shelf ? stars : null}
        </View>
        <View style={{ flexDirection: 'row', gap: 5 * u }}>
          <T look={look} size={shelf ? 13 : 15} color={p.overdue ? LATE : SOFT} lines={1} style={{ flexShrink: 1, lineHeight: (shelf ? 13 : 15) * 1.4 * u }}>
            {next ? `${p.overdue ? 'Late: ' : ''}${next.title}` : 'All clear'}
          </T>
          {others > 0 ? <T look={look} size={shelf ? 13 : 15} soft style={{ lineHeight: (shelf ? 13 : 15) * 1.4 * u }}>{`+${others}`}</T> : null}
        </View>
      </View>
      {shelf ? null : stars}
    </View>
  );
}

function DinnerPanel({ look, data, onPress, style }: { look: Look; data: HubData; onPress?: () => void; style?: ViewStyle }) {
  const d = data.dinner;
  const shelf = look.layout === 'shelf';
  const name = d?.name ?? (d?.vote ? 'Still deciding' : 'Not planned yet');
  const toBuy = data.shopping ? `${data.shopping} to buy` : undefined;
  return (
    <Panel look={look} title="Dinner" note={toBuy} onPress={onPress} hint="Opens the meal planner" style={style}>
      <T look={look} size={shelf ? 17 : 22} weight="semibold" lines={shelf ? 1 : 2} style={{ lineHeight: (shelf ? 17 : 22) * 1.36 * look.u, marginTop: shelf ? -6 * look.u : 0 }}>{name}</T>
      {d?.vote && !shelf ? <T look={look} size={15} soft lines={2}>{d.vote}</T> : null}
    </Panel>
  );
}

function WeatherLine({ look, data, hint, end, onPress }: { look: Look; data: HubData; hint?: boolean; end?: boolean; onPress?: () => void }) {
  const { u, layout } = look;
  const w = data.weather;
  const big = layout === 'wall' || layout === 'tablet';
  const dot = (big ? 5.4 : layout === 'shelf' ? 3.6 : 4) * u;
  if (!w) return <T look={look} size={15} soft>Weather shows here once it loads.</T>;
  const range = w.hi !== undefined && w.lo !== undefined ? `${w.hi}° / ${w.lo}°` : null;
  return (
    <Tap onPress={onPress} hint="Opens the forecast" style={(pressed) => ({ gap: 8 * u, opacity: pressed ? 0.7 : 1, alignItems: end ? 'flex-end' : undefined, maxWidth: '100%' })}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 * u, maxWidth: '100%' }}>
        <Icon name={w.icon} size={(big ? 46 : 34) * u} color={INK} />
        <DotMatrix text={`${w.temp}°`} dot={dot} gap={dot * 0.2} color={INK} label={`${w.temp} degrees`} />
        <View style={{ flexShrink: 1 }}>
          <T look={look} size={big ? 19 : 16} weight="semibold" lines={1}>{w.label}</T>
          <T look={look} size={big ? 16 : 14} soft lines={1}>{[w.place, range].filter(Boolean).join('  ')}</T>
        </View>
      </View>
      {hint && w.hint ? <T look={look} size={big ? 16 : 15} soft lines={2} style={end ? { textAlign: 'right' } : undefined}>{w.hint}</T> : null}
    </Tap>
  );
}

function Notice({ look, item, onPress }: { look: Look; item: NonNullable<HubData['announcement']>; onPress?: () => void }) {
  const { u, layout } = look;
  const flat = layout === 'wall' || layout === 'tablet';
  return (
    <Tap
      onPress={onPress}
      hint="Opens announcements"
      style={(pressed) => ({ flexDirection: 'row', alignItems: 'center', gap: 12 * u, backgroundColor: pressed ? PANEL_PRESSED : PANEL, borderRadius: 22 * u, borderCurve: 'continuous', paddingVertical: (layout === 'shelf' ? 10 : 14) * u, paddingHorizontal: (layout === 'shelf' ? 14 : 18) * u })}>
      <Icon name={item.important ? 'alert-circle' : 'megaphone'} size={22 * u} color={item.important ? STAR : INK} />
      <View style={{ flex: 1, flexDirection: flat ? 'row' : 'column', gap: flat ? 14 * u : 0 }}>
        <T look={look} size={16} weight="semibold" lines={1}>{item.title}</T>
        {item.body ? <T look={look} size={flat ? 16 : 14} soft lines={1} style={flat ? { flex: 1 } : undefined}>{item.body}</T> : null}
      </View>
    </Tap>
  );
}

function RoundButton({ label, icon, onPress }: { label: string; icon: IconName; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, backgroundColor: pressed ? PANEL_PRESSED : PANEL, alignItems: 'center', justifyContent: 'center' })}>
      <Icon name={icon} size={21} color={INK} />
    </Pressable>
  );
}
