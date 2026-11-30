import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Avatar, Icon, Text } from '@/components/ui';
import { useTheme } from '@/theme/theme-provider';

import { useHousehold } from './household-provider';

/** Horizontal avatar picker. `multiple` toggles several members; otherwise one (or none). */
export function MemberPicker({
  label,
  value,
  onChange,
  multiple,
  allowed,
}: {
  label: string;
  value: string[];
  onChange: (ids: string[]) => void;
  multiple?: boolean;
  /** Restrict selectable members (e.g. teens may only assign themselves). */
  allowed?: string[];
}) {
  const { colors, spacing } = useTheme();
  const { members } = useHousehold();
  const options = allowed ? members.filter((m) => allowed.includes(m.user_id)) : members;

  const toggle = (id: string) => {
    if (multiple) onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id]);
    else onChange(value.includes(id) ? [] : [id]);
  };

  return (
    <View style={{ gap: 8 }}>
      <Text variant="caption" tone="textSecondary">
        {label}
      </Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.md, paddingVertical: 4 }}>
        {options.map((m) => {
          const selected = value.includes(m.user_id);
          const name = m.profile?.display_name ?? 'Member';
          return (
            <Pressable
              key={m.user_id}
              accessibilityRole={multiple ? 'checkbox' : 'radio'}
              accessibilityState={{ checked: selected }}
              accessibilityLabel={name}
              onPress={() => toggle(m.user_id)}
              style={styles.item}>
              <View style={[styles.ring, { borderColor: selected ? colors.primary : 'transparent' }]}>
                <Avatar name={name} color={m.profile?.avatar_color} size={44} />
                {selected ? (
                  <View style={[styles.check, { backgroundColor: colors.primary, borderColor: colors.background }]}>
                    <Icon name="checkmark" size={11} color={colors.onPrimary} />
                  </View>
                ) : null}
              </View>
              <Text variant="caption" tone={selected ? 'text' : 'textSecondary'} numberOfLines={1} style={{ maxWidth: 64 }}>
                {name.split(' ')[0]}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  item: { alignItems: 'center', gap: 4 },
  ring: { borderWidth: 2.5, borderRadius: 30, padding: 2 },
  check: { position: 'absolute', right: -2, bottom: -2, width: 18, height: 18, borderRadius: 9, alignItems: 'center', justifyContent: 'center', borderWidth: 2 },
});
