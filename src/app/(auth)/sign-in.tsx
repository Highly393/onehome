import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, View } from 'react-native';

import { ScreenTitle } from '@/components/brand';
import { Button, Screen, Text, TextField, type TextFieldHandle } from '@/components/ui';
import { BackButton } from '@/components/back-button';
import { signIn } from '@/features/auth/api';
import { SocialSignIn } from '@/features/auth/social-buttons';
import { toUserMessage } from '@/lib/errors';
import { signInSchema, validate } from '@/lib/validation';

export default function SignIn() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const passwordRef = useRef<TextFieldHandle>(null);

  const submit = async () => {
    const result = validate(signInSchema, { email, password });
    if (!result.ok) return setErrors(result.errors);
    setErrors({});
    setLoading(true);
    try {
      await signIn(result.data.email, result.data.password);
      // Navigation happens automatically when the session changes.
    } catch (e) {
      setErrors({ _: toUserMessage(e) });
    } finally {
      setLoading(false);
    }
  };

  return (
    <Screen edgeTop>
      <BackButton />
      <ScreenTitle title="Welcome back" subtitle="Sign in to your household." />
      <SocialSignIn />
      <TextField
        label="Email"
        value={email}
        onChangeText={setEmail}
        error={errors.email}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        textContentType="emailAddress"
        returnKeyType="next"
        onSubmitEditing={() => passwordRef.current?.focus()}
        testID="sign-in-email"
      />
      <TextField
        ref={passwordRef}
        label="Password"
        value={password}
        onChangeText={setPassword}
        error={errors.password}
        secure
        autoComplete="current-password"
        textContentType="password"
        returnKeyType="go"
        onSubmitEditing={submit}
        testID="sign-in-password"
      />
      <Pressable accessibilityRole="link" onPress={() => router.push('/forgot-password')} style={{ alignSelf: 'flex-end' }} hitSlop={8}>
        <Text variant="caption" tone="primary" style={{ fontWeight: '700' }}>
          Forgot password?
        </Text>
      </Pressable>
      {errors._ ? (
        <Text tone="danger" accessibilityRole="alert">
          {errors._}
        </Text>
      ) : null}
      <View style={{ gap: 12, marginTop: 8 }}>
        <Button label="Sign in" onPress={submit} loading={loading} testID="sign-in-submit" />
        <Button label="Create an account instead" variant="ghost" onPress={() => router.replace('/sign-up')} />
      </View>
    </Screen>
  );
}
