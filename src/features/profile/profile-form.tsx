import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Avatar, Button, Text, TextField, useToast } from '@/components/ui';
import { useAuth } from '@/features/auth/auth-provider';
import { useProfileMutation } from '@/features/household/api';
import { deviceTimeZone } from '@/lib/dates';
import { displayNameSchema, validate } from '@/lib/validation';
import { accentSwatches } from '@/theme/tokens';
import { useTheme } from '@/theme/theme-provider';

export function ProfileForm({ submitLabel, completeOnboarding, onDone }: { submitLabel: string; completeOnboarding?: boolean; onDone?: () => void }) {
  const { profile, refreshProfile } = useAuth();
  const { colors } = useTheme();
  const toast = useToast();
  const mutation = useProfileMutation();
  const [name, setName] = useState(profile?.display_name ?? '');
  const [color, setColor] = useState(profile?.avatar_color ?? accentSwatches[0]);
  const [error, setError] = useState<string>();

  if (!profile) return null;

  const submit = () => {
    const result = validate(displayNameSchema, name);
    if (!result.ok) return setError(Object.values(result.errors)[0]);
    setError(undefined);
    mutation.mutate(
      {
        id: profile.id,
        display_name: result.data,
        avatar_color: color,
        timezone: deviceTimeZone(),
        ...(completeOnboarding ? { onboarded_at: new Date().toISOString() } : {}),
      },
      {
        onSuccess: async () => {
          await refreshProfile();
          toast.success(completeOnboarding ? 'You’re all set' : 'Profile saved');
          onDone?.();
        },
        onError: (e) => toast.error(e),
      },
    );
  };

  return (
    <View style={{ gap: 20 }}>
      <View style={{ alignItems: 'center', paddingVertical: 8 }}>
        <Avatar name={name || profile.display_name} color={color} size={88} />
      </View>
      <TextField label="Display name" value={name} onChangeText={setName} error={error} maxLength={60} autoCapitalize="words" testID="profile-name" />
      <View style={{ gap: 10 }}>
        <Text variant="caption" tone="textSecondary">
          Your colour
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
          {accentSwatches.map((c) => (
            <Pressable
              key={c}
              accessibilityRole="radio"
              accessibilityLabel={`Colour ${c}`}
              accessibilityState={{ selected: c === color }}
              onPress={() => setColor(c)}
              style={{
                width: 40,
                height: 40,
                borderRadius: 20,
                backgroundColor: c,
                borderWidth: 3,
                borderColor: c === color ? colors.text : 'transparent',
              }}
            />
          ))}
        </View>
      </View>
      <Button label={submitLabel} onPress={submit} loading={mutation.isPending} testID="profile-submit" />
    </View>
  );
}
