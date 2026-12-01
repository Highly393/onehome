import { StyleSheet, View } from 'react-native';

import { useTheme } from '@/theme/theme-provider';

import { Text } from './text';

export function initials(name: string | null | undefined): string {
  const parts = (name ?? '?').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const first = parts[0]?.[0] ?? '';
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '';
  return (first + last).toUpperCase();
}

export function Avatar({ name, color, size = 36 }: { name?: string | null; color?: string | null; size?: number }) {
  const { colors } = useTheme();
  return (
    <View
      accessibilityLabel={name ?? 'Member'}
      style={[
        styles.avatar,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: color ?? colors.primary,
          // A soft top light, like Contacts' monograms.
          experimental_backgroundImage: 'linear-gradient(180deg, rgba(255,255,255,0.28) 0%, rgba(255,255,255,0) 100%)',
        },
      ]}>
      <Text style={{ color: '#FFFFFF', fontSize: size * 0.4, fontWeight: '600', letterSpacing: 0.2 }}>{initials(name)}</Text>
    </View>
  );
}

export function AvatarStack({
  people,
  size = 30,
  max = 5,
  ringColor,
}: {
  people: { id: string; name?: string | null; color?: string | null }[];
  size?: number;
  max?: number;
  ringColor: string;
}) {
  const { colors } = useTheme();
  const shown = people.slice(0, max);
  const extra = people.length - shown.length;
  return (
    <View style={styles.stack}>
      {shown.map((p, i) => (
        <View key={p.id} style={{ marginLeft: i === 0 ? 0 : -size * 0.3, borderRadius: size, borderWidth: 2, borderColor: ringColor }}>
          <Avatar name={p.name} color={p.color} size={size} />
        </View>
      ))}
      {extra > 0 ? (
        <View
          style={[
            styles.avatar,
            { marginLeft: -size * 0.3, width: size + 4, height: size + 4, borderRadius: size, backgroundColor: colors.surfaceAlt },
          ]}>
          <Text variant="caption">+{extra}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  avatar: { alignItems: 'center', justifyContent: 'center' },
  stack: { flexDirection: 'row', alignItems: 'center' },
});
