import { StyleSheet, View } from 'react-native';

import type { WashProps } from './wash';

/** Web: the same gradient as a CSS background. */
export function Wash({ gradient, style }: WashProps) {
  return (
    <View pointerEvents="none" aria-hidden style={[StyleSheet.absoluteFill, style]}>
      <div style={{ position: 'absolute', inset: 0, backgroundImage: gradient }} />
    </View>
  );
}
