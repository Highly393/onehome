import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Wash } from '@/components/ui';

/** The floating iOS tab bar and the gap under it. */
const TAB_BAR = 84;
const FADE = 28;

/**
 * Fades the page out before it reaches the floating iOS tab bar. The bar is clear
 * glass that bends whatever is under it, which turns lines of text into gibberish.
 */
export function TabBarFade({ color }: { color: string }) {
  const insets = useSafeAreaInsets();
  if (process.env.EXPO_OS !== 'ios') return null;
  const height = Math.max(insets.bottom, TAB_BAR) + FADE;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height }}>
      <Wash gradient={`linear-gradient(180deg, ${color}00 0px, ${color}F2 ${FADE}px, ${color} 100%)`} />
    </View>
  );
}
