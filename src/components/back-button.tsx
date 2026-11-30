import { router } from 'expo-router';
import { Pressable } from 'react-native';

import { Icon } from '@/components/ui/icon';
import { useTheme } from '@/theme/theme-provider';

export function BackButton({ onPress }: { onPress?: () => void }) {
  const { colors, radius } = useTheme();
  if (!onPress && !router.canGoBack()) return null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Go back"
      hitSlop={10}
      onPress={onPress ?? (() => router.back())}
      style={({ pressed }) => ({
        width: 40,
        height: 40,
        borderRadius: radius.pill,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: pressed ? colors.surfaceAlt : colors.surface,
        borderColor: colors.border,
        borderWidth: 1,
      })}>
      <Icon name="chevron-back" size={20} color={colors.text} />
    </Pressable>
  );
}
