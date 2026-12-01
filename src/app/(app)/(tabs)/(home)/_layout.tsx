import { Stack } from 'expo-router';

import { useTheme } from '@/theme/theme-provider';

export default function Layout() {
  const { colors } = useTheme();
  // Home draws its own "Today"-style header, so the native one stays hidden.
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }} />;
}
