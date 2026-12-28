import { useEffect, useState } from 'react';
import { Keyboard, Platform, Pressable, StyleSheet, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { Icon, Text, type IconName } from '@/components/ui';
import { haptics } from '@/lib/haptics';
import { useTheme } from '@/theme/theme-provider';

import { BarGlass } from './bar-glass';
import { BEND_DEPTH, pullAt, tabAt, tabCenter } from './bend';
import { TAB_BAR_HEIGHT, useTabBarBottom } from './bar-size';

export interface GlassTab {
  name: string;
  title: string;
  icon: IconName;
  iconActive: IconName;
  badge?: number;
}

/** Space at each end, so the first and last tab sit clear of the round corners. */
const INSET = 7;
const MAX_WIDTH = 460;

/** Follows the thumb closely. */
const FOLLOW = { damping: 26, stiffness: 340, mass: 0.7 } as const;
/** Lets go loosely, so the glass springs a little past flat. */
const RELEASE = { damping: 9, stiffness: 190, mass: 0.7 } as const;

/**
 * A floating glass tab bar that gives way under the thumb. Tap a tab, or press and
 * slide along the bar; the dip follows and the tab under it opens on release.
 */
export function GlassTabBar({ tabs, index, onSelect }: { tabs: GlassTab[]; index: number; onSelect: (index: number) => void }) {
  const { colors, scheme } = useTheme();
  const reduced = useReducedMotion();
  const bottom = useTabBarBottom();
  const keyboard = useAndroidKeyboard();
  const [width, setWidth] = useState(0);
  const count = tabs.length;
  const dark = scheme === 'dark';

  const x = useSharedValue(0);
  const depth = useSharedValue(0);
  const dragging = useSharedValue(false);
  /** Stays true after a slide until the next press, so letting go isn't also read as a tap on the first tab. */
  const slid = useSharedValue(false);
  const over = useSharedValue(index);
  /** The tab being held down, if any. */
  const [held, setHeld] = useState<number | null>(null);

  // The highlight sits under the tab being held, otherwise under the open one. Working it out
  // from both, rather than moving it from the press handlers, means it can't be left behind:
  // a press can end after the tap has already changed tab.
  const target = width ? tabCenter(held ?? index, count, width, INSET) : 0;
  useEffect(() => {
    if (!target || dragging.get()) return;
    // The first placement, and any move with Reduce Motion on, is instant.
    x.set(reduced || !x.get() ? target : withSpring(target, FOLLOW));
  }, [target, reduced, x, dragging]);

  const press = (i: number) => {
    slid.set(false);
    setHeld(i);
    if (!reduced) depth.set(withSpring(BEND_DEPTH, FOLLOW));
  };
  const release = () => {
    setHeld(null);
    if (!dragging.get()) depth.set(reduced ? 0 : withSpring(0, RELEASE));
  };
  const choose = (i: number) => {
    if (slid.get()) return;
    haptics.select();
    onSelect(i);
  };

  const pan = usePanGesture({
    activeOffsetX: [-8, 8],
    onActivate: (e) => {
      dragging.set(true);
      slid.set(true);
      over.set(tabAt(e.x, count, width, INSET));
      if (!reduced) depth.set(withSpring(BEND_DEPTH, FOLLOW));
    },
    onUpdate: (e) => {
      const first = tabCenter(0, count, width, INSET);
      const last = tabCenter(count - 1, count, width, INSET);
      const at = Math.max(first, Math.min(last, e.x));
      x.set(reduced ? at : withSpring(at, FOLLOW));
      const now = tabAt(e.x, count, width, INSET);
      if (now !== over.get()) {
        over.set(now);
        scheduleOnRN(haptics.select);
      }
    },
    onDeactivate: (e) => {
      const to = e.canceled ? index : tabAt(e.x, count, width, INSET);
      dragging.set(false);
      depth.set(reduced ? 0 : withSpring(0, RELEASE));
      const center = tabCenter(to, count, width, INSET);
      x.set(reduced ? center : withSpring(center, FOLLOW));
      if (to !== index) scheduleOnRN(onSelect, to);
    },
  });

  // The highlight rides the dip.
  const lens = useAnimatedStyle(() => ({
    transform: [{ translateX: x.get() - LENS_WIDTH / 2 }, { translateY: depth.get() * 0.93 }, { scale: 1 + depth.get() * 0.006 }],
  }));

  if (keyboard) return null;
  return (
    <View pointerEvents="box-none" style={[styles.dock, { bottom }]}>
      <GestureDetector gesture={pan} touchAction="pan-y">
        <View testID="tab-bar" accessibilityRole="tablist" onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={styles.bar}>
          {width ? (
            <>
              <BarGlass width={width} height={TAB_BAR_HEIGHT} dark={dark} x={x} depth={depth} />
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.lens,
                  {
                    backgroundColor: dark ? 'rgba(255,255,255,0.12)' : 'rgba(40,24,70,0.07)',
                    borderColor: dark ? 'rgba(255,255,255,0.2)' : 'rgba(255,255,255,0.9)',
                  },
                  lens,
                ]}
              />
              {tabs.map((t, i) => (
                <Tab
                  key={t.name}
                  tab={t}
                  active={i === index}
                  color={i === index ? colors.primary : colors.textSecondary}
                  center={tabCenter(i, count, width, INSET)}
                  x={x}
                  depth={depth}
                  onPressIn={() => press(i)}
                  onPressOut={release}
                  onPress={() => choose(i)}
                />
              ))}
            </>
          ) : null}
        </View>
      </GestureDetector>
    </View>
  );
}

function Tab({
  tab,
  active,
  color,
  center,
  x,
  depth,
  onPress,
  onPressIn,
  onPressOut,
}: {
  tab: GlassTab;
  active: boolean;
  color: string;
  center: number;
  x: SharedValue<number>;
  depth: SharedValue<number>;
  onPress: () => void;
  onPressIn: () => void;
  onPressOut: () => void;
}) {
  // Neighbours sink with the glass they sit on; the one under the thumb also swells a little.
  const sink = useAnimatedStyle(() => {
    const d = depth.get() * pullAt(center - x.get());
    return { transform: [{ translateY: d * 0.93 }, { scale: 1 + Math.max(0, d) * 0.009 }] };
  });
  const badge = tab.badge ? (tab.badge > 99 ? '99+' : String(tab.badge)) : null;
  return (
    <Pressable
      testID={`tab-${tab.name.replace(/[()]/g, '')}`}
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      aria-selected={active}
      accessibilityLabel={badge ? `${tab.title}, ${badge} unread` : tab.title}
      onPress={onPress}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      style={styles.tab}>
      <Animated.View style={[styles.tabFace, sink]}>
        <Icon name={active ? tab.iconActive : tab.icon} size={23} color={color} />
        <Text maxFontSizeMultiplier={1.2} numberOfLines={1} style={{ color, fontSize: 10, lineHeight: 14, fontWeight: active ? '600' : '500' }}>
          {tab.title}
        </Text>
        {badge ? (
          <View style={styles.badge}>
            <Text maxFontSizeMultiplier={1} style={styles.badgeText}>
              {badge}
            </Text>
          </View>
        ) : null}
      </Animated.View>
    </Pressable>
  );
}

/** Android lifts the page above the keyboard, which would leave the bar sitting on the keys. */
function useAndroidKeyboard(): boolean {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const show = Keyboard.addListener('keyboardDidShow', () => setOpen(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setOpen(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return open;
}

const LENS_WIDTH = 62;

const styles = StyleSheet.create({
  dock: { position: 'absolute', left: 0, right: 0, alignItems: 'center', paddingHorizontal: 14 },
  bar: { width: '100%', maxWidth: MAX_WIDTH, height: TAB_BAR_HEIGHT, flexDirection: 'row', paddingHorizontal: INSET },
  lens: { position: 'absolute', left: 0, top: 6, width: LENS_WIDTH, height: TAB_BAR_HEIGHT - 12, borderRadius: 26, borderCurve: 'continuous', borderWidth: 1 },
  tab: { flex: 1, height: TAB_BAR_HEIGHT },
  tabFace: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2 },
  badge: { position: 'absolute', top: 7, left: '50%', marginLeft: 6, minWidth: 16, height: 16, borderRadius: 8, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FF3B30' },
  badgeText: { color: '#FFFFFF', fontSize: 10, lineHeight: 14, fontWeight: '700' },
});
