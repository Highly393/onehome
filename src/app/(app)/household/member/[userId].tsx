import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, View } from 'react-native';

import { close } from '@/lib/close';
import { Avatar, Button, Card, Chip, EmptyState, Screen, Skeleton, Text, TextField, useToast } from '@/components/ui';
import { useUserId } from '@/features/auth/auth-provider';
import { useHouseholdMutations } from '@/features/household/api';
import { useCurrentHousehold } from '@/features/household/household-provider';
import { can, invitableRoles, roleDescriptions, roleLabels } from '@/features/household/permissions';
import { formatDate } from '@/lib/dates';
import type { Role } from '@/lib/models';

export default function MemberDetail() {
  const { userId: targetId } = useLocalSearchParams<{ userId: string }>();
  const toast = useToast();
  const household = useCurrentHousehold();
  const me = useUserId();
  const member = household.membersById.get(targetId);
  const { updateMember, removeMember, transferOwnership } = useHouseholdMutations();
  // Follows the saved title until something is typed: the members can arrive
  // after the screen, and an empty box would then overwrite the real title.
  const [typed, setTitle] = useState<string | null>(null);
  const title = typed ?? member?.title ?? '';

  if (!household.members.length) return <Screen><Skeleton /></Screen>;
  if (!member) return <Screen><EmptyState icon="person-outline" title="Member not found" message="They may have left the household." /></Screen>;

  const isMe = member.user_id === me;
  const myRole = household.role;
  const canChangeRole = !isMe && can.changeRole(myRole, member.role);
  const canEditTitle = isMe || can.manageHousehold(myRole);
  const canRemove = !isMe && member.role !== 'owner' && can.manageHousehold(myRole) && (myRole === 'owner' || member.role !== 'admin');
  const name = member.profile?.display_name ?? 'Member';
  const roleOptions = invitableRoles.filter((r) => can.changeRole(myRole, r));

  const setRole = (role: Role) =>
    updateMember.mutate({ householdId: household.id, userId: member.user_id, role }, { onSuccess: () => toast.success(`${name} is now ${roleLabels[role]}`), onError: (e) => toast.error(e) });

  return (
    <Screen>
      <Stack.Screen options={{ title: name }} />
      <View style={{ alignItems: 'center', gap: 8 }}>
        <Avatar name={name} color={member.profile?.avatar_color} size={84} />
        <Text variant="title">{name}</Text>
        <Text tone="textSecondary">
          {roleLabels[member.role]} · joined {formatDate(new Date(member.joined_at), { month: 'short', year: 'numeric' })}
        </Text>
      </View>

      {canEditTitle ? (
        <Card style={{ gap: 10 }}>
          <TextField label="Family title" placeholder="e.g. Mum, Grandpa, Nanny" value={title} onChangeText={setTitle} maxLength={30} />
          {title !== (member.title ?? '') ? (
            <Button label="Save title" size="sm" onPress={() => updateMember.mutate({ householdId: household.id, userId: member.user_id, title }, { onSuccess: () => toast.success('Saved'), onError: (e) => toast.error(e) })} />
          ) : null}
        </Card>
      ) : member.title ? <Text align="center">{member.title}</Text> : null}

      {canChangeRole ? (
        <Card style={{ gap: 10 }}>
          <Text variant="bodyStrong">Role</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {roleOptions.map((r) => <Chip key={r} label={roleLabels[r]} selected={member.role === r} onPress={() => member.role !== r && setRole(r)} />)}
          </View>
          <Text variant="caption" tone="textMuted">{roleDescriptions[member.role]}</Text>
        </Card>
      ) : (
        <Card><Text variant="caption" tone="textSecondary">{roleDescriptions[member.role]}</Text></Card>
      )}

      {myRole === 'owner' && !isMe ? (
        <Button
          label="Make owner"
          variant="secondary"
          icon="ribbon-outline"
          onPress={() =>
            Alert.alert(`Make ${name} the owner?`, 'You’ll become an administrator. Only the new owner can undo this.', [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Transfer', style: 'destructive', onPress: () => transferOwnership.mutate({ householdId: household.id, userId: member.user_id }, { onSuccess: () => toast.success('Ownership transferred'), onError: (e) => toast.error(e) }) },
            ])
          }
        />
      ) : null}
      {canRemove ? (
        <Button
          label={`Remove ${name.split(' ')[0]}`}
          variant="danger"
          icon="person-remove-outline"
          loading={removeMember.isPending}
          onPress={() =>
            Alert.alert(`Remove ${name}?`, 'They’ll immediately lose access to this household.', [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Remove', style: 'destructive', onPress: () => removeMember.mutate({ householdId: household.id, userId: member.user_id }, { onSuccess: () => { toast.success(`${name} was removed`); close(); }, onError: (e) => toast.error(e) }) },
            ])
          }
        />
      ) : null}
    </Screen>
  );
}
