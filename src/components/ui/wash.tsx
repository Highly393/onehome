import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

export interface WashProps {
  /** A CSS gradient, e.g. "radial-gradient(...)" or "linear-gradient(...)". */
  gradient: string;
  style?: StyleProp<ViewStyle>;
}

/** A decorative gradient that fills its parent. */
export function Wash({ gradient, style }: WashProps) {
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[StyleSheet.absoluteFill, { experimental_backgroundImage: gradient }, style]}
    />
  );
}
