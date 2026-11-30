import { Stack } from 'expo-router';

import { useHousehold } from '@/features/household/household-provider';
import { useTheme } from '@/theme/theme-provider';

/**
 * Onboarding: create or join a household, invite family, finish profile.
 * Users who already belong to a household skip straight to their profile.
 */
export default function OnboardingLayout() {
  const { colors } = useTheme();
  const { households } = useHousehold();
  const hasHousehold = households.length > 0;
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}>
      <Stack.Protected guard={!hasHousehold}>
        <Stack.Screen name="index" />
        <Stack.Screen name="create-household" />
      </Stack.Protected>
      <Stack.Protected guard={hasHousehold}>
        <Stack.Screen name="invite-family" />
        <Stack.Screen name="profile-setup" />
      </Stack.Protected>
    </Stack>
  );
}
