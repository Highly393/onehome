import { router } from 'expo-router';
import { Pressable } from 'react-native';

import { Button, Text } from '@/components/ui';
import { SocialSignIn } from '@/features/auth/social-buttons';
import { WelcomeSlider } from '@/features/welcome/welcome-slider';
import { softInk } from '@/theme/tokens';

export default function Welcome() {
  return (
    <WelcomeSlider
      footer={
        <>
          <SocialSignIn onColor />
          <Button label="Create an account" variant="onColor" onPress={() => router.push('/sign-up')} testID="welcome-sign-up" />
          <Pressable accessibilityRole="button" onPress={() => router.push('/sign-in')} testID="welcome-sign-in" style={{ alignItems: 'center', paddingVertical: 8 }} hitSlop={6}>
            <Text style={[{ color: '#FFFFFF', fontWeight: '600' }, softInk]}>I already have an account</Text>
          </Pressable>
        </>
      }
    />
  );
}
