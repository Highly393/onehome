import { StyleSheet } from 'react-native';

import { Glass, Icon, PressableScale } from '@/components/ui';
import { useTheme } from '@/theme/theme-provider';

import { useOpenMenu } from './menu-context';

/** The round glass button that opens the side menu. `dark` is the picture behind it, if it sits on one. */
export function MenuButton({ dark }: { dark?: boolean }) {
  const { scheme } = useTheme();
  const open = useOpenMenu();
  const onDark = dark ?? scheme === 'dark';
  return (
    <PressableScale onPress={open} accessibilityLabel="Menu" testID="open-menu" scaleTo={0.9} hitSlop={6} haptic>
      <Glass dark={onDark} style={styles.button}>
        <Icon name="menu" size={22} color={onDark ? '#FFFFFF' : '#0A1222'} />
      </Glass>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  button: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
});
