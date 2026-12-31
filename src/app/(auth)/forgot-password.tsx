import { useState } from 'react';
import { Platform, View } from 'react-native';

import { Button, Text, TextField } from '@/components/ui';
import { requestPasswordReset, verifyResetCode } from '@/features/auth/api';
import { WaveScaffold } from '@/features/intro/wave-header';
import { toUserMessage } from '@/lib/errors';
import { emailSchema, validate } from '@/lib/validation';
import { useTheme } from '@/theme/theme-provider';

export default function ForgotPassword() {
  const { spacing } = useTheme();
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  // In the phone app, email links don't reliably open the app, so a code is typed instead.
  const useCode = Platform.OS !== 'web';
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState<string>();
  const [verifying, setVerifying] = useState(false);

  const submit = async () => {
    const result = validate(emailSchema, email);
    if (!result.ok) return setError(Object.values(result.errors)[0]);
    setError(undefined);
    setLoading(true);
    try {
      await requestPasswordReset(result.data);
      setSent(true);
    } catch (e) {
      setError(toUserMessage(e));
    } finally {
      setLoading(false);
    }
  };

  const submitCode = async () => {
    const digits = code.replace(/\s/g, '');
    if (!/^\d{6,10}$/.test(digits)) return setCodeError('Enter the code from the email');
    setCodeError(undefined);
    setVerifying(true);
    try {
      await verifyResetCode(email.trim(), digits);
    } catch (e) {
      const expired = (e as { code?: string }).code === 'otp_expired';
      setCodeError(expired ? 'That code is wrong or has expired. Check it, or send a new one.' : toUserMessage(e));
    } finally {
      setVerifying(false);
    }
  };

  const startAgain = () => {
    setSent(false);
    setCode('');
    setCodeError(undefined);
  };

  return (
    <WaveScaffold
      title="Reset your password"
      subtitle={
        !sent
          ? 'Enter your email and we’ll send you a secure reset email.'
          : useCode
            ? 'If an account exists for that email, a code is on its way. Type it here.'
            : 'If an account exists for that email, a reset link is on its way. Open it in this browser.'
      }>
      {!sent ? (
        <View style={{ gap: spacing.lg }}>
          <TextField
            label="Email"
            value={email}
            onChangeText={setEmail}
            error={error}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            returnKeyType="send"
            onSubmitEditing={submit}
          />
          <Button label="Send reset email" onPress={submit} loading={loading} />
        </View>
      ) : useCode ? (
        <View style={{ gap: spacing.lg }}>
          <TextField
            label="Code from the email"
            value={code}
            onChangeText={setCode}
            error={codeError}
            autoComplete="one-time-code"
            textContentType="oneTimeCode"
            keyboardType="number-pad"
            onSubmitEditing={submitCode}
          />
          <Button label="Continue" onPress={submitCode} loading={verifying} />
          <Button label="Send a new code" variant="ghost" onPress={startAgain} />
        </View>
      ) : (
        <Text tone="textSecondary">You can close this screen.</Text>
      )}
    </WaveScaffold>
  );
}
