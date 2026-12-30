import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, Text, type IconName } from '@/components/ui';
import { PrivateModal } from '@/components/ui/private-modal';
import { useTheme } from '@/theme/theme-provider';

export interface MenuAction {
  label: string;
  icon: IconName;
  destructive?: boolean;
  onPress: () => void;
}

/** The sheet that slides up when a message is held. */
export function MessageMenu({ visible, title, note, actions, onClose }: { visible: boolean; title: string; note?: string; actions: MenuAction[]; onClose: () => void }) {
  const { colors, spacing } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <PrivateModal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: colors.overlay }} onPress={onClose} accessibilityLabel="Close menu">
        <View style={{ backgroundColor: colors.surface, borderTopLeftRadius: 22, borderTopRightRadius: 22, borderCurve: 'continuous', paddingTop: spacing.lg, paddingBottom: insets.bottom + spacing.md }}>
          <View style={{ paddingHorizontal: spacing.xl, paddingBottom: spacing.sm, gap: 2 }}>
            <Text variant="bodyStrong" numberOfLines={2}>{title}</Text>
            {note ? <Text variant="caption" tone="textSecondary">{note}</Text> : null}
          </View>
          {actions.map((a) => (
            <Pressable
              key={a.label}
              onPress={() => {
                onClose();
                a.onPress();
              }}
              accessibilityRole="button"
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: spacing.lg,
                minHeight: 52,
                paddingHorizontal: spacing.xl,
                borderTopWidth: StyleSheet.hairlineWidth,
                borderTopColor: colors.border,
                backgroundColor: pressed ? colors.surfaceAlt : 'transparent',
              })}>
              <Icon name={a.icon} size={21} color={a.destructive ? colors.danger : colors.text} />
              <Text style={{ fontSize: 16 }} tone={a.destructive ? 'danger' : 'text'}>{a.label}</Text>
            </Pressable>
          ))}
        </View>
      </Pressable>
    </PrivateModal>
  );
}
