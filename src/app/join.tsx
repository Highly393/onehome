import { router, useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Card, Icon, Screen, Text, TextField, useToast } from '@/components/ui';
import { previewInvitation, useHouseholdMutations } from '@/features/household/api';
import { useHousehold } from '@/features/household/household-provider';
import { formatCode } from '@/features/household/invite-panel';
import { roleLabels } from '@/features/household/permissions';
import { formatDate } from '@/lib/dates';
import { toUserMessage } from '@/lib/errors';
import { inviteCodeSchema } from '@/lib/validation';
import { useTheme } from '@/theme/theme-provider';

export default function Join() {
  const params = useLocalSearchParams<{ code?: string }>();
  const { colors } = useTheme();
  const toast = useToast();
  const { accept } = useHouseholdMutations();
  const { select, refetch } = useHousehold();
  const [code, setCode] = useState(params.code ?? '');
  const [submitted, setSubmitted] = useState<string | null>(() => inviteCodeSchema.safeParse(params.code ?? '').data ?? null);
  const [formatError, setFormatError] = useState<string>();
  const previewQuery = useQuery({
    queryKey: ['invite-preview', submitted],
    enabled: !!submitted,
    retry: false,
    queryFn: () => previewInvitation(submitted!),
  });
  const preview = submitted ? (previewQuery.data ?? null) : null;
  const error =
    formatError ??
    (previewQuery.error
      ? toUserMessage(previewQuery.error)
      : submitted && previewQuery.isSuccess && !previewQuery.data
        ? 'This code is invalid, already used, or expired. Ask for a new one.'
        : undefined);

  const check = (raw: string) => {
    const parsed = inviteCodeSchema.safeParse(raw);
    if (!parsed.success) return setFormatError(parsed.error.issues[0]?.message);
    setFormatError(undefined);
    setSubmitted(parsed.data);
  };

  const join = () => {
    const parsed = inviteCodeSchema.safeParse(code);
    if (!parsed.success) return;
    accept.mutate(
      { code: parsed.data },
      {
        onSuccess: async (householdId) => {
          select(householdId);
          await refetch();
          toast.success(`Welcome to ${preview?.household_name ?? 'your household'}`);
          // Route guards move the user on (to profile setup or the dashboard).
          if (router.canGoBack()) router.back();
          else router.replace('/');
        },
        onError: (e) => toast.error(e),
      },
    );
  };

  return (
    <Screen>
      <Text tone="textSecondary">Enter the 12-character code from your invitation.</Text>
      <TextField
        label="Invitation code"
        placeholder="XXXX-XXXX-XXXX"
        value={preview ? formatCode(inviteCodeSchema.safeParse(code).data ?? code) : code}
        onChangeText={(t) => {
          setCode(t);
          setSubmitted(null);
          setFormatError(undefined);
        }}
        error={error}
        autoCapitalize="characters"
        autoCorrect={false}
        maxLength={16}
        style={{ letterSpacing: 2, fontWeight: '700' }}
        testID="join-code"
      />
      {preview ? (
        <Card style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Icon name="home" size={22} color={colors.primary} />
            <Text variant="heading" style={{ flex: 1 }}>
              {preview.household_name}
            </Text>
          </View>
          <Text tone="textSecondary">
            You’ll join as {roleLabels[preview.role]}. Invitation valid until {formatDate(new Date(preview.expires_at))}.
          </Text>
          <Button label="Join household" onPress={join} loading={accept.isPending} testID="join-accept" />
        </Card>
      ) : (
        <Button label="Check code" onPress={() => check(code)} loading={previewQuery.isFetching} testID="join-check" />
      )}
    </Screen>
  );
}
