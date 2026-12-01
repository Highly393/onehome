import * as AppleAuthentication from 'expo-apple-authentication';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { Button, Text, useToast } from '@/components/ui';
import { useTheme } from '@/theme/theme-provider';

import { appleSignInAvailable, SignInCancelled, signInWithApple, signInWithGoogle } from './social';

/**
 * "Continue with Apple / Google", shown on the welcome and sign-in screens.
 * onColor: white Apple button and a glass Google button, side by side, for the pastel welcome.
 */
export function SocialSignIn({ onColor = false }: { onColor?: boolean }) {
  const { scheme, colors } = useTheme();
  const toast = useToast();
  const [apple, setApple] = useState(false);
  const [busy, setBusy] = useState<'apple' | 'google' | null>(null);

  useEffect(() => {
    let live = true;
    appleSignInAvailable().then((ok) => live && setApple(ok));
    return () => {
      live = false;
    };
  }, []);

  const run = async (which: 'apple' | 'google', fn: () => Promise<void>) => {
    setBusy(which);
    try {
      await fn();
    } catch (e) {
      if (!(e instanceof SignInCancelled)) toast.error(e);
    } finally {
      setBusy(null);
    }
  };

  if (onColor) {
    return (
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {apple ? (
          <AppleAuthentication.AppleAuthenticationButton
            buttonType={AppleAuthentication.AppleAuthenticationButtonType.SIGN_IN}
            buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.WHITE}
            cornerRadius={26}
            style={{ flex: 1, height: 52, opacity: busy ? 0.6 : 1 }}
            onPress={() => !busy && run('apple', signInWithApple)}
          />
        ) : null}
        <View style={{ flex: 1 }}>
          <Button label={apple ? 'Google' : 'Continue with Google'} icon="logo-google" variant="glass" loading={busy === 'google'} disabled={!!busy} onPress={() => run('google', signInWithGoogle)} testID="google-sign-in" />
        </View>
      </View>
    );
  }

  return (
    <View style={{ gap: 10 }}>
      {apple ? (
        <AppleAuthentication.AppleAuthenticationButton
          buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
          buttonStyle={scheme === 'dark' ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
          cornerRadius={26}
          style={{ height: 52, opacity: busy ? 0.6 : 1 }}
          onPress={() => !busy && run('apple', signInWithApple)}
        />
      ) : null}
      <Button label="Continue with Google" icon="logo-google" variant="secondary" loading={busy === 'google'} disabled={!!busy} onPress={() => run('google', signInWithGoogle)} testID="google-sign-in" />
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
