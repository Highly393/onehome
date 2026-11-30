import * as Clipboard from 'expo-clipboard';
import * as Linking from 'expo-linking';
import { useState } from 'react';
import { Share, View } from 'react-native';

import { Button, Card, Chip, Icon, Text, TextField, useToast } from '@/components/ui';
import { formatDate } from '@/lib/dates';
import type { Role } from '@/lib/models';
import { emailSchema } from '@/lib/validation';
import { useTheme } from '@/theme/theme-provider';

import { useHouseholdMutations } from './api';
import { can, invitableRoles, roleDescriptions, roleLabels } from './permissions';

export function formatCode(code: string): string {
  return code.replace(/(.{4})(?=.)/g, '$1-');
}

/** Generates a single-use invitation code and lets the user share it. */
export function InvitePanel({ householdId, householdName, myRole }: { householdId: string; householdName: string; myRole: Role }) {
  const { colors, radius, spacing } = useTheme();
  const toast = useToast();
  const { invite } = useHouseholdMutations();
  const roles = invitableRoles.filter((r) => can.inviteRole(myRole, r));
  const [role, setRole] = useState<Role>(roles.includes('adult') ? 'adult' : (roles[0] ?? 'adult'));
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState<string>();
  const [result, setResult] = useState<{ code: string; expires_at: string } | null>(null);

  const generate = () => {
    const trimmed = email.trim();
    if (trimmed && !emailSchema.safeParse(trimmed).success) return setEmailError('Enter a valid email or leave it blank');
    setEmailError(undefined);
    invite.mutate(
      { householdId, role, email: trimmed || undefined },
      { onSuccess: (r) => setResult(r), onError: (e) => toast.error(e) },
    );
  };

  if (result) {
    const link = Linking.createURL('/join', { queryParams: { code: result.code } });
    const message = `You're invited to join "${householdName}" on OneHome.\n\nOpen this link on your phone: ${link}\n\nOr enter code ${formatCode(result.code)} in the app. It expires ${formatDate(new Date(result.expires_at))}.`;
    return (
      <View style={{ gap: spacing.lg }}>
        <Card style={{ alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xxl }}>
          <Text variant="overline" tone="textMuted">
            Invitation code · {roleLabels[role]}
          </Text>
          <Text
            selectable
            testID="invite-code"
            style={{ fontSize: 28, fontWeight: '800', letterSpacing: 2, color: colors.text, fontVariant: ['tabular-nums'] }}>
            {formatCode(result.code)}
          </Text>
          <Text variant="caption" tone="textSecondary" align="center">
            Single use · expires {formatDate(new Date(result.expires_at))}
          </Text>
        </Card>
        <View style={{ flexDirection: 'row', gap: spacing.md }}>
          <Button
            label="Copy"
            icon="copy-outline"
            variant="secondary"
            style={{ flex: 1 }}
            onPress={async () => {
              await Clipboard.setStringAsync(formatCode(result.code));
              toast.success('Code copied');
            }}
          />
          <Button label="Share" icon="share-outline" style={{ flex: 1 }} onPress={() => Share.share({ message }).catch(() => undefined)} />
        </View>
        <View style={{ flexDirection: 'row', gap: 10, backgroundColor: colors.warningSoft, padding: spacing.md, borderRadius: radius.md }}>
          <Icon name="shield-checkmark-outline" size={18} color={colors.warning} />
          <Text variant="caption" tone="textSecondary" style={{ flex: 1 }}>
            We only store a scrambled version of this code, so it can’t be shown again. Share it privately.
          </Text>
        </View>
        <Button label="Create another invitation" variant="ghost" onPress={() => setResult(null)} />
      </View>
    );
  }

  return (
    <View style={{ gap: spacing.lg }}>
      <View style={{ gap: 10 }}>
        <Text variant="caption" tone="textSecondary">
          Their role
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {roles.map((r) => (
            <Chip key={r} label={roleLabels[r]} selected={role === r} onPress={() => setRole(r)} />
          ))}
        </View>
        <Text variant="caption" tone="textMuted">
          {roleDescriptions[role]}
        </Text>
      </View>
      <TextField
        label="Their email (optional)"
        hint="If set, only an account with this email can use the code."
        value={email}
        onChangeText={setEmail}
        error={emailError}
        autoCapitalize="none"
        keyboardType="email-address"
      />
      <Button label="Create invitation" icon="person-add-outline" onPress={generate} loading={invite.isPending} testID="invite-create" />
    </View>
  );
}
