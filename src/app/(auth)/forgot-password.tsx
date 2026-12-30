import { useState } from 'react';
import { View } from 'react-native';

import { Button, Text, TextField } from '@/components/ui';
import { requestPasswordReset } from '@/features/auth/api';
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

  return (
    <WaveScaffold
      title="Reset your password"
      subtitle={
          sent
            ? 'If an account exists for that email, a reset link is on its way. Open it on this phone.'
          : 'Enter your email and we’ll send you a secure reset link.'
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
          <Button label="Send reset link" onPress={submit} loading={loading} />
        </View>
      ) : (
        <Text tone="textSecondary">You can close this screen.</Text>
      )}
    </WaveScaffold>
  );
}
