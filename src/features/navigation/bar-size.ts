import { useSafeAreaInsets } from 'react-native-safe-area-context';

/** Height of the floating glass tab bar, on Android and the web. */
export const TAB_BAR_HEIGHT = 64;

/** The gap under the bar: room for the glass to bend into, clear of the home indicator. */
export function useTabBarBottom(): number {
  return Math.max(useSafeAreaInsets().bottom - 6, 18);
}
