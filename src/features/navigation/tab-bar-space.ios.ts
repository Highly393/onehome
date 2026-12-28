import { useSafeAreaInsets } from 'react-native-safe-area-context';

/** Apple's floating tab bar and the gap under it. */
const NATIVE_BAR = 84;

/** How much of the bottom of a tab the bar covers. Pages leave this much empty at their end. */
export function useTabBarSpace(): number {
  return Math.max(useSafeAreaInsets().bottom, NATIVE_BAR);
}
