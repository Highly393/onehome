import { useState } from 'react';
import { View } from 'react-native';

import { Button, Text, useToast } from '@/components/ui';
import { useTheme } from '@/theme/theme-provider';

import { SignInCancelled, signInWithGoogle } from './social';

/**
 * "Continue with Google", shown on the welcome and sign-in screens.
 * onColor: a glass button for the pastel welcome.
 */
export function SocialSignIn({ onColor = false }: { onColor?: boolean }) {
  const { colors } = useTheme();
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  const google = async () => {
    setBusy(true);
    try {
      await signInWithGoogle();
    } catch (e) {
      if (!(e instanceof SignInCancelled)) toast.error(e);
    } finally {
      setBusy(false);
    }
  };

  const button = <Button label="Continue with Google" icon="logo-google" variant={onColor ? 'glass' : 'secondary'} loading={busy} disabled={busy} onPress={google} testID="google-sign-in" />;
  if (onColor) return button;

  return (
    <View style={{ gap: 10 }}>
      {button}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 4 }}>
        <View style={{ flex: 1, height: 1, backgroundColor: colors.border }} />
        <Text variant="caption" tone="textMuted">
          or
        </Text>
        <View style={{ flex: 1, height: 1, backgroundColor: colors.border }} />
      </View>
    </View>
  );
}
