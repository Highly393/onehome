import * as Notifications from 'expo-notifications';
import { router, Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';

import { Button, Card, Checkbox, EmptyState, Icon, QueryState, Screen, Text, useToast } from '@/components/ui';
import { useUserId } from '@/features/auth/auth-provider';
import { useReminderMutations, useReminders } from '@/features/home/api';
import { useCurrentHousehold } from '@/features/household/household-provider';
import { ensurePermission } from '@/features/reminders/local-notifications';
import { formatDateTime } from '@/lib/dates';
import type { Reminder } from '@/lib/models';
import { useTheme } from '@/theme/theme-provider';

export default function Reminders() {
  const { colors, spacing } = useTheme();
  const toast = useToast();
  const household = useCurrentHousehold();
  const userId = useUserId();
  const reminders = useReminders(household.id);
  const { update, remove } = useReminderMutations(household.id);
  const [permission, setPermission] = useState<boolean | null>(null);

  useEffect(() => {
    Notifications.getPermissionsAsync().then((p) => setPermission(p.granted)).catch(() => setPermission(false));
  }, []);

  const now = new Date();
  const sections = (data: Reminder[]) => [
    { title: 'Upcoming', data: data.filter((r) => !r.is_done && new Date(r.remind_at) >= now) },
    { title: 'Past due', data: data.filter((r) => !r.is_done && new Date(r.remind_at) < now) },
    { title: 'Done', data: data.filter((r) => r.is_done) },
  ].filter((s) => s.data.length);

  return (
    <Screen onRefresh={() => reminders.refetch()} refreshing={reminders.isRefetching}>
      <Stack.Screen
        options={{
          headerRight: () => (
            <Pressable accessibilityRole="button" accessibilityLabel="New reminder" onPress={() => router.push('/reminder/edit')} hitSlop={10} testID="reminder-add">
              <Icon name="add-circle" size={26} color={colors.primary} />
            </Pressable>
          ),
        }}
      />
      {permission === false ? (
        <Card style={{ gap: 8 }}>
          <Text variant="bodyStrong">Turn on alerts</Text>
          <Text variant="caption" tone="textSecondary">Allow notifications so reminders can alert you on this phone at the right time.</Text>
          <Button label="Allow notifications" size="sm" onPress={async () => setPermission(await ensurePermission())} />
        </Card>
      ) : null}
      <QueryState
        query={reminders}
        isEmpty={(d) => d.length === 0}
        empty={<EmptyState icon="alarm-outline" scene="clock" title="No reminders" message="Set personal reminders, or household ones everyone sees." actionLabel="New reminder" onAction={() => router.push('/reminder/edit')} />}>
        {(data) => (
          <View style={{ gap: spacing.xl }}>
            {sections(data).map((s) => (
              <View key={s.title} style={{ gap: spacing.sm }}>
                <Text variant="overline" tone={s.title === 'Past due' ? 'warning' : 'textMuted'}>{s.title}</Text>
                {s.data.map((r) => {
                  const mine = r.created_by === userId;
                  // A parent can also finish off a household reminder someone else left behind.
                  const manage = mine || (r.scope === 'household' && (household.role === 'owner' || household.role === 'admin'));
                  return (
                    <Card key={r.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                      {manage ? (
                        <Checkbox checked={r.is_done} label={`Mark ${r.title} done`} onToggle={() => update.mutate({ id: r.id, input: { is_done: !r.is_done } }, { onError: (e) => toast.error(e) })} />
                      ) : (
                        <Icon name="people-outline" size={20} color={colors.primary} />
                      )}
                      <Pressable style={{ flex: 1, gap: 2 }} disabled={!manage} onPress={() => router.push({ pathname: '/reminder/edit', params: { id: r.id } })} accessibilityRole={manage ? 'button' : undefined}>
                        <Text variant="bodyStrong" style={r.is_done ? { textDecorationLine: 'line-through', color: colors.textMuted } : undefined}>{r.title}</Text>
                        <Text variant="caption" tone="textSecondary">
                          {formatDateTime(new Date(r.remind_at))} · {r.scope === 'household' ? 'Household' : 'Only you'}
                        </Text>
                      </Pressable>
                      {manage ? (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Delete ${r.title}`}
                          hitSlop={10}
                          onPress={() =>
                            Alert.alert('Delete reminder?', undefined, [
                              { text: 'Cancel', style: 'cancel' },
                              { text: 'Delete', style: 'destructive', onPress: () => remove.mutate(r.id, { onError: (e) => toast.error(e) }) },
                            ])
                          }>
                          <Icon name="trash-outline" size={18} color={colors.textMuted} />
                        </Pressable>
                      ) : null}
                    </Card>
                  );
                })}
              </View>
            ))}
          </View>
        )}
      </QueryState>
    </Screen>
  );
}
