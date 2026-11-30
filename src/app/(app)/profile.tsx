import { router } from 'expo-router';
import { useState } from 'react';

import { Button, Card, Screen, SectionHeader, Text, TextField, useToast } from '@/components/ui';
import { updatePassword } from '@/features/auth/api';
import { useAuth } from '@/features/auth/auth-provider';
import { ProfileForm } from '@/features/profile/profile-form';
import { passwordSchema } from '@/lib/validation';

export default function Profile() {
  const { session } = useAuth();
  const toast = useToast();
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);

  const changePassword = async () => {
    const r = passwordSchema.safeParse(password);
    if (!r.success) return setError(r.error.issues[0]?.message);
    setError(undefined);
    setSaving(true);
    try {
      await updatePassword(r.data);
      setPassword('');
      toast.success('Password changed');
    } catch (e) {
      toast.error(e);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen>
      <ProfileForm submitLabel="Save profile" onDone={() => router.back()} />
      <SectionHeader title="Account" />
      <Card style={{ gap: 12 }}>
        <Text variant="caption" tone="textSecondary">Signed in as {session?.user.email}</Text>
        <TextField label="New password" value={password} onChangeText={setPassword} error={error} secure autoComplete="new-password" />
        <Button label="Change password" variant="secondary" size="sm" onPress={changePassword} loading={saving} disabled={!password} />
      </Card>
    </Screen>
  );
}
