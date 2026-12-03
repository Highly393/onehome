import { StyleSheet, View } from 'react-native';

import type { DotFieldProps } from './dot-field';

/** Web: the same halftone grid, drawn with a CSS background. */
export function DotField({ color, pitch = 12, dot = 2.4, style }: DotFieldProps) {
  const r = dot / 2;
  return (
    <View pointerEvents="none" aria-hidden style={[StyleSheet.absoluteFill, style]}>
      <div
        style={{
          position: 'absolute',
          inset: 0,
          backgroundImage: `radial-gradient(circle at center, ${color} ${r}px, transparent ${r + 0.6}px)`,
          backgroundSize: `${pitch}px ${pitch}px`,
        }}
      />
    </View>
  );
}
