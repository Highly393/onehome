import { useSafeAreaInsets } from 'react-native-safe-area-context';

/** Height of the floating glass tab bar. */
export const TAB_BAR_HEIGHT = 64;

/** The gap under the bar: room for the glass to bend into, clear of the home indicator. */
export function useTabBarBottom(): number {
  return Math.max(useSafeAreaInsets().bottom - 6, 18);
}

/** How much of the bottom of a tab the bar covers. Pages leave this much empty at their end. */
export function useTabBarSpace(): number {
  return useTabBarBottom() + TAB_BAR_HEIGHT;
}
