import { Image } from 'expo-image';
import { View, type StyleProp, type ViewStyle } from 'react-native';

import { PressableScale, useToast } from '@/components/ui';
import { haptics } from '@/lib/haptics';

import { findSock, SOCKS, useFoundSocks, type SockId } from './store';

/** One of the five socks the cat hid. Tap it and it's gone. */
export function HiddenSock({ id, style }: { id: SockId; style?: StyleProp<ViewStyle> }) {
  const found = useFoundSocks();
  const toast = useToast();
  if (!found || found.includes(id)) return null;

  const take = () => {
    haptics.light();
    const count = findSock(id);
    toast.show(count < SOCKS.length ? `You found a sock. ${count} of ${SOCKS.length}.` : `All ${SOCKS.length} socks! Mom can sit down now.`, 'success');
  };

  return (
    <View style={[{ alignSelf: 'flex-end' }, style]}>
      <PressableScale onPress={take} accessibilityLabel="A hidden sock" scaleTo={0.8} hitSlop={10} testID={`sock-${id}`}>
        <Image source={require('@/../assets/images/pixel/sock.png')} style={{ width: 29, height: 36 }} contentFit="contain" />
      </PressableScale>
    </View>
  );
}
