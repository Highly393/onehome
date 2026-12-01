import { useState, type ReactNode } from 'react';
import { Pressable, type AccessibilityRole, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';

import { motion } from '@/theme/tokens';
import { haptics } from '@/lib/haptics';

export interface PressableScaleProps {
  children: ReactNode;
  onPress?: () => void;
  onLongPress?: () => void;
  style?: StyleProp<ViewStyle>;
  /** Style for the outer touch target, e.g. `{ flex: 1 }` in a row. */
  containerStyle?: StyleProp<ViewStyle>;
  /** How far the element sinks while pressed. Apple uses ~0.97 for cards. */
  scaleTo?: number;
  haptic?: boolean;
  disabled?: boolean;
  accessibilityRole?: AccessibilityRole;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  accessibilityState?: { disabled?: boolean; busy?: boolean; selected?: boolean; checked?: boolean };
  hitSlop?: number;
  testID?: string;
}

/**
 * Press feedback that feels physical: the element sinks on press-in (not on release)
 * and settles back with a short ease-out, on the UI thread via a Reanimated CSS transition.
 */
export function PressableScale({
  children,
  onPress,
  onLongPress,
  style,
  containerStyle,
  scaleTo = 0.97,
  haptic = false,
  disabled,
  accessibilityRole = 'button',
  hitSlop,
  testID,
  ...a11y
}: PressableScaleProps) {
  const [pressed, setPressed] = useState(false);
  const reduced = useReducedMotion();
  const scale = pressed && !reduced ? scaleTo : 1;

  return (
    <Pressable
      testID={testID}
      accessibilityRole={accessibilityRole}
      {...a11y}
      disabled={disabled}
      hitSlop={hitSlop}
      style={containerStyle}
      pressRetentionOffset={12}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      onLongPress={onLongPress}
      onPress={() => {
        if (haptic) haptics.select();
        onPress?.();
      }}>
      <Animated.View
        style={[
          style,
          {
            opacity: pressed && reduced ? 0.7 : 1,
            transform: [{ scale }],
            transitionProperty: ['transform', 'opacity'],
            transitionDuration: motion.press,
            transitionTimingFunction: 'ease-out',
          },
        ]}>
        {children}
      </Animated.View>
    </Pressable>
  );
}
