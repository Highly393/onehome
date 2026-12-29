import { useWindowDimensions } from 'react-native';
import { initialWindowMetrics, useSafeAreaInsets } from 'react-native-safe-area-context';

/**
 * The space to leave for the status bar. Just after launch an iPhone can report less than
 * the real figure, which puts a page's header under the clock. Held upright, it never
 * needs less than the window had when the app started, so that is the floor.
 */
export function useTopInset(): number {
  const { width, height } = useWindowDimensions();
  const { top } = useSafeAreaInsets();
  return height > width ? Math.max(top, initialWindowMetrics?.insets.top ?? 0) : top;
}
