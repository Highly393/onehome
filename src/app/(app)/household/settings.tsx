import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, View } from 'react-native';

import { AvatarStack, Button, Card, Chip, Divider, ListRow, Screen, SectionHeader, Text, TextField, useToast } from '@/components/ui';
import { useUserId } from '@/features/auth/auth-provider';
import { useHouseholdMutations, useInvitations } from '@/features/household/api';
import { useCurrentHousehold, useHousehold } from '@/features/household/household-provider';
import { householdKinds } from '@/features/household/kinds';
import { can, roleLabels } from '@/features/household/permissions';
import { formatDate } from '@/lib/dates';
import type { HouseholdKind } from '@/lib/models';
import { householdNameSchema } from '@/lib/validation';
import { useTheme } from '@/theme/theme-provider';

export default function HouseholdSettings() {
  const { colors, spacing } = useTheme();
  const toast = useToast();
  const household = useCurrentHousehold();
  const userId = useUserId();
  const { households, select } = useHousehold();
  const isAdmin = can.manageHousehold(household.role);
  const isOwner = household.role === 'owner';
  const invitations = useInvitations(household.id, isAdmin);
  const { update, remove, revokeInvite, removeMember } = useHouseholdMutations();
  // What was typed, for this household only. Untouched fields follow the saved
  // values, so switching households or another admin's rename can't be undone by Save.
  const [draft, setDraft] = useState<{ id: string; name?: string; kind?: HouseholdKind }>({ id: household.id });
  const edits = draft.id === household.id ? draft : { id: household.id };
  const name = edits.name ?? household.name;
  const kind = edits.kind ?? household.kind;
  const setName = (value: string) => setDraft({ ...edits, name: value });
  const setKind = (value: HouseholdKind) => setDraft({ ...edits, kind: value });
  const dirty = name.trim() !== household.name || kind !== household.kind;

  const save = () => {
    const r = householdNameSchema.safeParse(name);
    if (!r.success) return toast.error(r.error.issues[0]?.message);
    update.mutate({ id: household.id, name: r.data, kind }, { onSuccess: () => { setDraft({ id: household.id }); toast.success('Household updated'); }, onError: (e) => toast.error(e) });
  };

  const leave = () =>
    Alert.alert(`Leave ${household.name}?`, 'You’ll lose access to its calendar, tasks and lists. You’ll need a new invitation to rejoin.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Leave',
        style: 'destructive',
        onPress: () =>
          removeMember.mutate(
            { householdId: household.id, userId },
            { onSuccess: () => toast.success('You left the household'), onError: (e) => toast.error(e) },
          ),
      },
    ]);

  const destroy = () =>
    Alert.alert(`Delete ${household.name}?`, 'This permanently deletes the household and everything in it for every member. This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete forever',
        style: 'destructive',
        onPress: () =>
          remove.mutate(household.id, {
            onSuccess: () => {
              const other = households.find((h) => h.id !== household.id);
              if (other) select(other.id);
              toast.success('Household deleted');
              router.dismissAll();
            },
            onError: (e) => toast.error(e),
          }),
      },
    ]);

  return (
    <Screen>
      <Card style={{ gap: spacing.md, alignItems: 'flex-start' }}>
        <AvatarStack people={household.members.map((m) => ({ id: m.user_id, name: m.profile?.display_name, color: m.profile?.avatar_color }))} ringColor={colors.surface} />
        <Text variant="title">{household.name}</Text>
        <Text variant="caption" tone="textSecondary">You are {roleLabels[household.role].toLowerCase()} · created {formatDate(new Date(household.created_at), { month: 'short', year: 'numeric' })}</Text>
      </Card>

      {isAdmin ? (
        <>
          <SectionHeader title="Details" />
          <TextField label="Household name" value={name} onChangeText={setName} maxLength={60} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {householdKinds.map((k) => <Chip key={k.value} label={k.label} icon={k.icon} selected={kind === k.value} onPress={() => setKind(k.value)} />)}
          </View>
          {dirty ? <Button label="Save changes" onPress={save} loading={update.isPending} /> : null}
        </>
      ) : null}

      <SectionHeader title="People" />
      <Card style={{ paddingVertical: spacing.xs }}>
        <ListRow icon="people-outline" title="Members" subtitle={`${household.members.length} in this household`} onPress={() => router.push('/household/members')} />
        {isAdmin ? (
          <>
            <Divider />
            <ListRow icon="person-add-outline" title="Invite someone" onPress={() => router.push('/household/invite')} />
          </>
        ) : null}
      </Card>

      {isAdmin && invitations.data?.length ? (
        <>
          <SectionHeader title="Pending invitations" />
          <Card style={{ paddingVertical: spacing.xs }}>
            {invitations.data.map((inv, i) => (
              <View key={inv.id}>
                {i ? <Divider /> : null}
                <ListRow
                  icon="mail-outline"
                  title={`${roleLabels[inv.role]}${inv.email ? ` · ${inv.email}` : ''}`}
                  subtitle={`Expires ${formatDate(new Date(inv.expires_at))}`}
                  right={<Button label="Revoke" size="sm" variant="ghost" onPress={() => revokeInvite.mutate(inv.id, { onSuccess: () => toast.success('Invitation revoked'), onError: (e) => toast.error(e) })} />}
                />
              </View>
            ))}
          </Card>
        </>
      ) : null}

      {households.length > 1 ? (
        <>
          <SectionHeader title="Your households" />
          <Card style={{ paddingVertical: spacing.xs }}>
            {households.map((h, i) => (
              <View key={h.id}>
                {i ? <Divider /> : null}
                <ListRow icon={h.id === household.id ? 'checkmark-circle' : 'home-outline'} title={h.name} subtitle={roleLabels[h.role]} onPress={h.id === household.id ? undefined : () => { select(h.id); router.back(); }} />
              </View>
            ))}
          </Card>
        </>
      ) : null}

      <SectionHeader title="Danger zone" />
      <Card style={{ paddingVertical: spacing.xs }}>
        {isOwner ? (
          <ListRow icon="trash-outline" title="Delete household" subtitle="Permanently remove it for everyone" destructive onPress={destroy} />
        ) : (
          <ListRow icon="exit-outline" title="Leave household" destructive onPress={leave} />
        )}
      </Card>
    </Screen>
  );
}
