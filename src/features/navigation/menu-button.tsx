import { StyleSheet, View } from 'react-native';

import { Glass, Icon, PressableScale } from '@/components/ui';
import { useDashboardCounts } from '@/features/home/api';
import { useCurrentHousehold } from '@/features/household/household-provider';
import { useTheme } from '@/theme/theme-provider';

import { useOpenMenu } from './menu-context';

/**
 * The round glass button that opens the side menu. `dark` is the picture behind it, if it sits on one.
 * A red dot says there are unread announcements inside.
 */
export function MenuButton({ dark }: { dark?: boolean }) {
  const { scheme, colors } = useTheme();
  const unread = useDashboardCounts(useCurrentHousehold().id).data?.unread_announcements;
  const open = useOpenMenu();
  const onDark = dark ?? scheme === 'dark';
  return (
    <PressableScale onPress={open} accessibilityLabel={unread ? `Menu, ${unread} unread announcements` : 'Menu'} testID="open-menu" scaleTo={0.9} hitSlop={6} haptic>
      <Glass dark={onDark} style={styles.button}>
        <Icon name="menu" size={22} color={onDark ? '#FFFFFF' : '#0A1222'} />
      </Glass>
      {unread ? <View style={[styles.dot, { backgroundColor: colors.danger }]} /> : null}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  dot: { position: 'absolute', top: 1, right: 1, width: 10, height: 10, borderRadius: 5 },
  button: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
});
