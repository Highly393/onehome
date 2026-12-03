import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

export interface DotFieldProps {
  /** Dot colour, usually a translucent white or ink. */
  color: string;
  /** Distance between dot centres. */
  pitch?: number;
  /** Dot diameter. */
  dot?: number;
  style?: StyleProp<ViewStyle>;
}

/** A halftone grid of dots that fills its parent. Purely decorative. */
export function DotField({ color, pitch = 12, dot = 2.4, style }: DotFieldProps) {
  const r = dot / 2;
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        StyleSheet.absoluteFill,
        {
          experimental_backgroundImage: `radial-gradient(circle at center, ${color} ${r}px, transparent ${r + 0.6}px)`,
          experimental_backgroundSize: `${pitch}px ${pitch}px`,
          experimental_backgroundRepeat: 'repeat',
        },
        style,
      ]}
    />
  );
}
