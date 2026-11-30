import { useState } from 'react';

import { ScreenTitle } from '@/components/brand';
import { Button, Screen, TextField, useToast } from '@/components/ui';
import { signOut, updatePassword } from '@/features/auth/api';
import { useAuth } from '@/features/auth/auth-provider';
import { passwordSchema, validate } from '@/lib/validation';

export default function ResetPassword() {
  const { setRecovering } = useAuth();
  const toast = useToast();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    const result = validate(passwordSchema, password);
    if (!result.ok) return setErrors({ password: Object.values(result.errors)[0] ?? 'Invalid password' });
    if (password !== confirm) return setErrors({ confirm: 'Passwords don’t match' });
    setErrors({});
    setLoading(true);
    try {
      await updatePassword(result.data);
      toast.success('Password updated');
      setRecovering(false);
    } catch (e) {
      toast.error(e);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Screen edgeTop>
      <ScreenTitle title="Choose a new password" subtitle="You’ll stay signed in on this device." />
      <TextField label="New password" value={password} onChangeText={setPassword} error={errors.password} secure autoComplete="new-password" />
      <TextField label="Confirm password" value={confirm} onChangeText={setConfirm} error={errors.confirm} secure autoComplete="new-password" />
      <Button label="Update password" onPress={submit} loading={loading} />
      <Button
        label="Cancel and sign out"
        variant="ghost"
        onPress={() => {
          setRecovering(false);
          signOut().catch(() => undefined);
        }}
      />
    </Screen>
  );
}
