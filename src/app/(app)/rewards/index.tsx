import { router, Stack } from 'expo-router';
import { Alert, Pressable, View } from 'react-native';

import { Avatar, Button, Card, DotMeter, EmptyState, Icon, QueryState, Screen, Text, useToast } from '@/components/ui';
import { useUserId } from '@/features/auth/auth-provider';
import { useCurrentHousehold } from '@/features/household/household-provider';
import { can } from '@/features/household/permissions';
import {
  useClaims,
  usePointBalances,
  usePointHistory,
  useRewardMutations,
  useRewards,
  useWaitingChores,
  type EntryWithTask,
} from '@/features/rewards/api';
import { chartOrder, pointsLabel, progressToward, rewardStatus, signed } from '@/features/rewards/points';
import { timeAgo } from '@/lib/dates';
import { useTheme } from '@/theme/theme-provider';

export default function Rewards() {
  const { colors, spacing } = useTheme();
  const toast = useToast();
  const household = useCurrentHousehold();
  const userId = useUserId();
  const adult = can.editTaskDetails(household.role);
  const balances = usePointBalances(household.id);
  const rewards = useRewards(household.id);
  const waiting = useWaitingChores(household.id);
  const claims = useClaims(household.id);
  const history = usePointHistory(household.id, userId);
  const { claim, settle, review } = useRewardMutations(household.id);

  const me = balances.data?.find((b) => b.user_id === userId);
  const myBalance = me?.balance ?? 0;
  const name = (id: string) => household.membersById.get(id)?.profile?.display_name ?? 'Someone';
  const pendingClaims = (claims.data ?? []).filter((c) => c.status === 'pending');
  const claimsToShow = adult ? pendingClaims : pendingClaims.filter((c) => c.user_id === userId);
  const choresToShow = (waiting.data ?? []).filter((e) => adult && e.user_id !== userId);
  const refetchAll = () => Promise.all([balances.refetch(), rewards.refetch(), waiting.refetch(), claims.refetch(), history.refetch()]);

  const confirmClaim = (id: string, title: string, cost: number) =>
    Alert.alert(`Claim “${title}”?`, `This uses ${pointsLabel(cost)}. A parent will hand it over.`, [
      { text: 'Not yet', style: 'cancel' },
      {
        text: 'Claim',
        onPress: () => claim.mutate(id, { onSuccess: () => toast.success('Claimed! A parent has been told'), onError: (e) => toast.error(e) }),
      },
    ]);

  const chart = chartOrder(
    household.members.map((m) => ({ user_id: m.user_id, role: m.role, name: m.profile?.display_name ?? 'Member', member: m })),
    balances.data ?? [],
  );

  return (
    <Screen onRefresh={refetchAll} refreshing={balances.isRefetching}>
      <Stack.Screen
        options={{
          headerRight: adult
            ? () => (
                <Pressable accessibilityRole="button" accessibilityLabel="New reward" onPress={() => router.push('/rewards/edit')} hitSlop={10} testID="reward-add">
                  <Icon name="add-circle" size={26} color={colors.primary} />
                </Pressable>
              )
            : undefined,
        }}
      />

      {/* Your points */}
      <Card style={{ gap: 6, alignItems: 'center', paddingVertical: spacing.xl }}>
        <Text variant="overline" tone="textSecondary">Your points</Text>
        <Text variant="display" style={{ fontSize: 56, lineHeight: 62 }} accessibilityLabel={pointsLabel(myBalance)} testID="my-points">
          {myBalance}
        </Text>
        {me?.waiting ? (
          <Text variant="caption" tone="warning">{pointsLabel(me.waiting)} waiting for a parent’s OK</Text>
        ) : (
          <Text variant="caption" tone="textMuted" align="center">
            {adult ? 'Put points on chores, then add rewards to spend them on.' : 'Finish chores with a ★ to earn points.'}
          </Text>
        )}
      </Card>

      {/* Waiting for a decision */}
      {choresToShow.length || claimsToShow.length ? (
        <View style={{ gap: spacing.sm }}>
          <Text variant="overline" tone="warning">{adult ? 'Waiting for your OK' : 'Waiting for a parent'}</Text>
          {choresToShow.map((e) => (
            <ChoreRow
              key={e.id}
              entry={e}
              who={name(e.user_id)}
              busy={review.isPending}
              onDecide={(approve) =>
                review.mutate(
                  { id: e.id, approve },
                  { onSuccess: () => toast.success(approve ? `${signed(e.amount)} for ${name(e.user_id)}` : 'Sent back to try again'), onError: (err) => toast.error(err) },
                )
              }
            />
          ))}
          {claimsToShow.map((c) => (
            <Card key={c.id} style={{ gap: 10 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Icon name="gift" size={20} color={colors.primary} />
                <View style={{ flex: 1 }}>
                  <Text variant="bodyStrong">{c.title}</Text>
                  <Text variant="caption" tone="textSecondary">
                    {c.user_id === userId ? 'You' : name(c.user_id)} claimed it · {pointsLabel(c.cost)} · {timeAgo(new Date(c.created_at))}
                  </Text>
                </View>
              </View>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {adult ? (
                  <>
                    <Button label="Given" icon="checkmark" size="sm" style={{ flex: 1 }} loading={settle.isPending}
                      onPress={() => settle.mutate({ id: c.id, action: 'give' }, { onSuccess: () => toast.success('Reward handed over'), onError: (e) => toast.error(e) })} />
                    <Button label="Decline" variant="secondary" size="sm" style={{ flex: 1 }}
                      onPress={() => settle.mutate({ id: c.id, action: 'decline' }, { onSuccess: () => toast.success('Declined. Points returned'), onError: (e) => toast.error(e) })} />
                  </>
                ) : null}
                {c.user_id === userId && !adult ? (
                  <Button label="Cancel claim" variant="secondary" size="sm" style={{ flex: 1 }}
                    onPress={() => settle.mutate({ id: c.id, action: 'cancel' }, { onSuccess: () => toast.success('Cancelled. Points are back'), onError: (e) => toast.error(e) })} />
                ) : null}
              </View>
            </Card>
          ))}
        </View>
      ) : null}

      {/* Family chart */}
      {chart.length ? (
        <View style={{ gap: spacing.sm }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text variant="overline" tone="textMuted">Family points</Text>
            {adult ? (
              <Pressable accessibilityRole="button" onPress={() => router.push('/rewards/give')} hitSlop={8}>
                <Text variant="caption" tone="primary" style={{ fontWeight: '600' }}>Give points</Text>
              </Pressable>
            ) : null}
          </View>
          <Card style={{ gap: 12 }}>
            {chart.map((m, i) => (
              <View key={m.user_id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Text variant="caption" tone="textMuted" style={{ width: 16 }}>{i + 1}</Text>
                <Avatar name={m.name} color={m.member.profile?.avatar_color} size={30} />
                <View style={{ flex: 1 }}>
                  <Text variant="bodyStrong">{m.user_id === userId ? `${m.name} (you)` : m.name}</Text>
                  <Text variant="caption" tone="textMuted">
                    {pointsLabel(m.earned)} earned{m.waiting ? ` · ${m.waiting} waiting` : ''}
                  </Text>
                </View>
                <Text variant="heading" style={{ fontVariant: ['tabular-nums'] }}>★ {m.balance}</Text>
              </View>
            ))}
          </Card>
        </View>
      ) : null}

      {/* Rewards shop */}
      <View style={{ gap: spacing.sm }}>
        <Text variant="overline" tone="textMuted">Rewards</Text>
        <QueryState
          query={rewards}
          isEmpty={(d) => d.length === 0}
          skeletonRows={2}
          empty={
            <EmptyState
              icon="gift-outline"
              scene="gift"
              title="No rewards yet"
              message={adult ? 'Add things worth saving up for, like screen time, a treat or a day out.' : 'Ask a parent to add some rewards to save up for.'}
              actionLabel={adult ? 'Add a reward' : undefined}
              onAction={adult ? () => router.push('/rewards/edit') : undefined}
            />
          }>
          {(list) => (
            <View style={{ gap: spacing.sm }}>
              {list.map((r) => {
                const ready = myBalance >= r.cost;
                return (
                  <Card key={r.id} style={{ gap: 10 }} onPress={adult ? () => router.push({ pathname: '/rewards/edit', params: { id: r.id } }) : undefined}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                      <Icon name="gift-outline" size={22} color={ready ? colors.primary : colors.textMuted} />
                      <View style={{ flex: 1 }}>
                        <Text variant="bodyStrong">{r.title}</Text>
                        <Text variant="caption" tone="textSecondary">★ {r.cost} · {rewardStatus(myBalance, r.cost)}</Text>
                      </View>
                      <Button label="Claim" size="sm" disabled={!ready} loading={claim.isPending && claim.variables === r.id}
                        onPress={() => confirmClaim(r.id, r.title, r.cost)} testID={`claim-${r.id}`} />
                    </View>
                    {!ready ? <DotMeter value={progressToward(myBalance, r.cost)} count={24} dot={5} /> : null}
                  </Card>
                );
              })}
            </View>
          )}
        </QueryState>
      </View>

      {/* Your history */}
      {history.data?.length ? (
        <View style={{ gap: spacing.sm }}>
          <Text variant="overline" tone="textMuted">Your recent points</Text>
          <Card style={{ gap: 10 }}>
            {history.data.map((e) => (
              <View key={e.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Icon name={e.kind === 'reward' ? 'gift-outline' : e.kind === 'bonus' ? 'sparkles-outline' : 'checkmark-circle-outline'} size={18} color={colors.textSecondary} />
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={1}>{historyLabel(e, (cid) => claims.data?.find((c) => c.id === cid)?.title)}</Text>
                  <Text variant="caption" tone="textMuted">
                    {timeAgo(new Date(e.created_at))}{e.approved ? '' : ' · waiting for OK'}
                  </Text>
                </View>
                <Text variant="bodyStrong" style={{ color: e.amount > 0 ? colors.primary : colors.textSecondary, fontVariant: ['tabular-nums'] }}>
                  {signed(e.amount)}
                </Text>
              </View>
            ))}
          </Card>
        </View>
      ) : null}
    </Screen>
  );
}

function historyLabel(e: EntryWithTask, claimTitle: (id: string) => string | undefined): string {
  if (e.kind === 'chore') return e.task?.title ?? 'A chore';
  if (e.kind === 'reward') return (e.claim_id && claimTitle(e.claim_id)) || 'A reward';
  return e.note ? `Bonus: ${e.note}` : e.amount > 0 ? 'Bonus points' : 'Points taken away';
}

function ChoreRow({ entry, who, busy, onDecide }: { entry: EntryWithTask; who: string; busy: boolean; onDecide: (approve: boolean) => void }) {
  const { colors } = useTheme();
  return (
    <Card style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Icon name="checkmark-done" size={20} color={colors.primary} />
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong">{entry.task?.title ?? 'A chore'}</Text>
          <Text variant="caption" tone="textSecondary">{who} finished it · {timeAgo(new Date(entry.created_at))}</Text>
        </View>
        <Text variant="heading" style={{ color: colors.warning }}>★ {entry.amount}</Text>
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button label="Approve" icon="checkmark" size="sm" style={{ flex: 1 }} loading={busy} onPress={() => onDecide(true)} />
        <Button label="Send back" variant="secondary" size="sm" style={{ flex: 1 }} onPress={() => onDecide(false)} />
      </View>
    </Card>
  );
}
