import { router } from 'expo-router';
import { View } from 'react-native';

import { ScreenTitle } from '@/components/brand';
import { Button, Card, Icon, Screen, Text, useToast, type IconName } from '@/components/ui';
import { signOut } from '@/features/auth/api';
import { useAuth } from '@/features/auth/auth-provider';
import { useTheme } from '@/theme/theme-provider';

function Option({ icon, title, body, onPress, testID }: { icon: IconName; title: string; body: string; onPress: () => void; testID?: string }) {
  const { colors, radius } = useTheme();
  return (
    <Card onPress={onPress} accessibilityLabel={title} style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
      <View testID={testID} style={{ backgroundColor: colors.primarySoft, borderRadius: radius.md, padding: 12 }}>
        <Icon name={icon} size={24} color={colors.primary} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="heading">{title}</Text>
        <Text variant="caption" tone="textSecondary">
          {body}
        </Text>
      </View>
      <Icon name="chevron-forward" size={18} color={colors.textMuted} />
    </Card>
  );
}

export default function OnboardingStart() {
  const toast = useToast();
  const { profile } = useAuth();
  const first = profile?.display_name.split(' ')[0];
  return (
    <Screen edgeTop>
      <ScreenTitle
        step="Step 1 of 3"
        title={first ? `Welcome, ${first}` : 'Welcome'}
        subtitle="Let’s set up your home. You can create a new household or join one you’ve been invited to."
      />
      <Option
        icon="home-outline"
        title="Create a household"
        body="Start fresh and invite your family."
        onPress={() => router.push('/create-household')}
        testID="onboarding-create"
      />
      <Option
        icon="key-outline"
        title="Join with an invitation"
        body="Enter the code a family member shared with you."
        onPress={() => router.push('/join')}
        testID="onboarding-join"
      />
      <Button label="Sign out" variant="ghost" onPress={() => signOut().catch((e) => toast.error(e))} style={{ marginTop: 16 }} />
    </Screen>
  );
}
