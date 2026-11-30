import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
type IconColor = ComponentProps<typeof Ionicons>['color'];

export type IconName = ComponentProps<typeof Ionicons>['name'];

export function Icon({ name, size = 20, color }: { name: IconName; size?: number; color: NonNullable<IconColor> | null }) {
  return <Ionicons name={name} size={size} color={color ?? undefined} accessibilityElementsHidden importantForAccessibility="no" />;
}
