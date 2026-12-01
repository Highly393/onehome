import { StyleSheet, View } from 'react-native';

import { Icon, Text } from '@/components/ui';

import type { HeroKind } from './slides';

const INK = '#1C1C1E';
const MUTED = '#8E8E93';

/** The object in the middle of each slide: a little piece of the real app. */
export function HeroObject({ kind, color, scale }: { kind: HeroKind; color: string; scale: number }) {
  return <View style={{ transform: [{ scale }] }}>{BODIES[kind](color)}</View>;
}

const card = (children: React.ReactNode, extra?: object) => <View style={[styles.card, extra]}>{children}</View>;

const BODIES: Record<HeroKind, (c: string) => React.ReactNode> = {
  calendar: (c) =>
    card(
      <>
        <View style={[styles.calTop, { backgroundColor: '#FF3B30' }]}>
          <Text style={styles.calMonth}>DECEMBER</Text>
        </View>
        <Text style={styles.calDay}>TUESDAY</Text>
        <Text style={styles.calNum}>1</Text>
        <View style={[styles.pill, { backgroundColor: c }]}>
          <Icon name="school" size={14} color="#FFFFFF" />
          <Text style={styles.pillText}>School run · 7:30</Text>
        </View>
      </>,
      { width: 200, alignItems: 'center', paddingBottom: 16 },
    ),
  list: (c) =>
    card(
      <View style={{ gap: 12 }}>
        <Text style={styles.cardTitle}>Groceries</Text>
        {[
          ['Milk', true],
          ['Mangoes', true],
          ['Bread', false],
          ['Eggs', false],
        ].map(([label, done]) => (
          <View key={label as string} style={styles.row}>
            <View style={[styles.check, done ? { backgroundColor: c, borderColor: c } : null]}>{done ? <Icon name="checkmark" size={13} color="#FFFFFF" /> : null}</View>
            <Text style={[styles.rowText, done ? { color: MUTED, textDecorationLine: 'line-through' } : null]}>{label as string}</Text>
          </View>
        ))}
      </View>,
      { width: 200, padding: 18 },
    ),
  task: (c) =>
    card(
      <View style={{ gap: 14 }}>
        <View style={styles.row}>
          <View style={[styles.avatar, { backgroundColor: '#AF52DE' }]}>
            <Text style={styles.avatarText}>L</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.cardTitle}>Bins out</Text>
            <Text style={styles.cardSub}>Layla · tonight 9 PM</Text>
          </View>
        </View>
        <View style={[styles.doneBtn, { backgroundColor: c }]}>
          <Icon name="checkmark-circle" size={18} color="#FFFFFF" />
          <Text style={styles.pillText}>Done, nice one!</Text>
        </View>
      </View>,
      { width: 210, padding: 18 },
    ),
  map: (c) =>
    card(
      <View style={[styles.mapArea, { backgroundColor: '#E8F1E4' }]}>
        <View style={[styles.road, { top: 46, transform: [{ rotate: '-12deg' }] }]} />
        <View style={[styles.road, { top: 104, transform: [{ rotate: '8deg' }] }]} />
        <View style={[styles.road, { width: 14, height: 200, left: 120, top: -20, transform: [{ rotate: '18deg' }] }]} />
        <View style={[styles.mapPin, { left: 36, top: 58, backgroundColor: '#0A84FF' }]}>
          <Text style={styles.avatarText}>O</Text>
        </View>
        <View style={[styles.mapPin, { left: 120, top: 100, backgroundColor: c }]}>
          <Text style={styles.avatarText}>S</Text>
        </View>
        <View style={[styles.mapPin, { left: 140, top: 22, backgroundColor: '#AF52DE' }]}>
          <Text style={styles.avatarText}>L</Text>
        </View>
      </View>,
      { width: 210, padding: 8 },
    ),
};

const styles = StyleSheet.create({
  card: { backgroundColor: '#FFFFFF', borderRadius: 28, borderCurve: 'continuous', overflow: 'hidden', boxShadow: '0 18px 40px rgba(60,40,80,0.22)' },
  calTop: { alignSelf: 'stretch', paddingVertical: 8, alignItems: 'center' },
  calMonth: { color: '#FFFFFF', fontWeight: '700', fontSize: 13, letterSpacing: 2 },
  calDay: { color: MUTED, fontWeight: '600', fontSize: 12, letterSpacing: 1.5, marginTop: 10 },
  calNum: { color: INK, fontWeight: '700', fontSize: 72, lineHeight: 84 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999 },
  pillText: { color: '#FFFFFF', fontWeight: '600', fontSize: 13 },
  cardTitle: { color: INK, fontWeight: '700', fontSize: 17 },
  cardSub: { color: MUTED, fontSize: 12.5 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  rowText: { color: INK, fontWeight: '500', fontSize: 15 },
  check: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: '#D1D1D6', alignItems: 'center', justifyContent: 'center' },
  avatar: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#FFFFFF', fontWeight: '700', fontSize: 15 },
  doneBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 11, borderRadius: 999 },
  mapArea: { height: 170, borderRadius: 22, overflow: 'hidden' },
  road: { position: 'absolute', left: -20, width: 260, height: 12, backgroundColor: '#FFFFFF' },
  mapPin: { position: 'absolute', width: 38, height: 38, borderRadius: 19, borderWidth: 3, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', boxShadow: '0 3px 8px rgba(0,0,0,0.25)' },
});
