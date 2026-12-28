import { TAB_BAR_HEIGHT, useTabBarBottom } from './bar-size';

/** How much of the bottom of a tab the bar covers. Pages leave this much empty at their end. */
export function useTabBarSpace(): number {
  return useTabBarBottom() + TAB_BAR_HEIGHT;
}
