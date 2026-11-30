import { router } from 'expo-router';
import { Pressable, View } from 'react-native';

import { Avatar, Button, Card, Divider, Icon, Screen, Text } from '@/components/ui';
import { useUserId } from '@/features/auth/auth-provider';
import { useCurrentHousehold } from '@/features/household/household-provider';
import { can, roleLabels } from '@/features/household/permissions';
import type { Role } from '@/lib/models';
import { useTheme } from '@/theme/theme-provider';

const ORDER: Role[] = ['owner', 'admin', 'adult', 'teen', 'child', 'helper'];

export default function Members() {
  const { colors, spacing } = useTheme();
  const household = useCurrentHousehold();
  const userId = useUserId();
  const sorted = [...household.members].sort((a, b) => ORDER.indexOf(a.role) - ORDER.indexOf(b.role));

  return (
    <Screen>
      <Card style={{ paddingVertical: spacing.xs }}>
        {sorted.map((m, i) => (
          <View key={m.user_id}>
            {i ? <Divider /> : null}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${m.profile?.display_name}, ${roleLabels[m.role]}`}
              onPress={() => router.push({ pathname: '/household/member/[userId]', params: { userId: m.user_id } })}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: spacing.md }}>
              <Avatar name={m.profile?.display_name} color={m.profile?.avatar_color} size={42} />
              <View style={{ flex: 1 }}>
                <Text variant="bodyStrong">
                  {m.profile?.display_name}
                  {m.user_id === userId ? <Text tone="textMuted"> (you)</Text> : null}
                </Text>
                <Text variant="caption" tone="textSecondary">
                  {roleLabels[m.role]}
                  {m.title ? ` · ${m.title}` : ''}
                </Text>
              </View>
              <Icon name="chevron-forward" size={18} color={colors.textMuted} />
            </Pressable>
          </View>
        ))}
      </Card>
      {can.manageHousehold(household.role) ? (
        <Button label="Invite someone" icon="person-add-outline" onPress={() => router.push('/household/invite')} />
      ) : null}
      <Text variant="caption" tone="textMuted" align="center">
        Only members of {household.name} can see this list.
      </Text>
    </Screen>
  );
}
