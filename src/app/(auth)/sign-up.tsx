import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { View } from 'react-native';

import { ScreenTitle } from '@/components/brand';
import { Button, Card, Icon, Screen, Text, TextField, type TextFieldHandle, useToast } from '@/components/ui';
import { resendConfirmation, signUp } from '@/features/auth/api';
import { WaveScaffold } from '@/features/intro/wave-header';
import { toUserMessage } from '@/lib/errors';
import { signUpSchema, validate } from '@/lib/validation';
import { useTheme } from '@/theme/theme-provider';

export default function SignUp() {
  const { colors } = useTheme();
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [confirmSent, setConfirmSent] = useState(false);
  const [resending, setResending] = useState(false);
  const toast = useToast();
  const emailRef = useRef<TextFieldHandle>(null);
  const passwordRef = useRef<TextFieldHandle>(null);

  const submit = async () => {
    const result = validate(signUpSchema, { displayName, email, password });
    if (!result.ok) return setErrors(result.errors);
    setErrors({});
    setLoading(true);
    try {
      const needsConfirm = await signUp(result.data.displayName, result.data.email, result.data.password);
      if (needsConfirm) setConfirmSent(true);
    } catch (e) {
      setErrors({ _: toUserMessage(e) });
    } finally {
      setLoading(false);
    }
  };

  const resend = async () => {
    setResending(true);
    try {
      await resendConfirmation(email.trim());
      toast.success('Sent again. It can take a minute to arrive.');
    } catch (e) {
      toast.error(e);
    } finally {
      setResending(false);
    }
  };

  if (confirmSent) {
    return (
      <Screen edgeTop>
        <ScreenTitle title="Check your inbox" subtitle={`We sent a confirmation link to ${email.trim()}. Open it on this phone, then sign in.`} />
        <Card style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
          <Icon name="mail-unread-outline" size={24} color={colors.primary} />
          <Text tone="textSecondary" style={{ flex: 1 }}>
            Didn’t get it? Check your spam folder first, then send it again.
          </Text>
        </Card>
        <Button label="Go to sign in" onPress={() => router.replace('/sign-in')} />
        <Button label="Send the email again" variant="ghost" onPress={resend} loading={resending} testID="resend-confirmation" />
      </Screen>
    );
  }

  return (
    <WaveScaffold title="Create your account" subtitle="It takes less than a minute.">
      <TextField
        label="Your name"
        value={displayName}
        onChangeText={setDisplayName}
        error={errors.displayName}
        autoComplete="name"
        textContentType="name"
        returnKeyType="next"
        onSubmitEditing={() => emailRef.current?.focus()}
        testID="sign-up-name"
      />
      <TextField
        ref={emailRef}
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
        testID="sign-up-email"
      />
      <TextField
        ref={passwordRef}
        label="Password"
        value={password}
        onChangeText={setPassword}
        error={errors.password}
        hint="At least 8 characters with a letter and a number."
        secure
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="go"
        onSubmitEditing={submit}
        testID="sign-up-password"
      />
      {errors._ ? (
        <Text tone="danger" accessibilityRole="alert">
          {errors._}
        </Text>
      ) : null}
      <View style={{ gap: 12, marginTop: 8 }}>
        <Button label="Create account" onPress={submit} loading={loading} testID="sign-up-submit" />
        <Text variant="caption" tone="textMuted" align="center">
          Your household’s data is private to its members. By creating an account you agree to the terms of use.
        </Text>
        <Button label="Read the privacy policy" variant="ghost" onPress={() => router.push('/privacy')} />
        <Button label="Read the terms of use" variant="ghost" onPress={() => router.push('/terms')} />
      </View>
    </WaveScaffold>
  );
}
