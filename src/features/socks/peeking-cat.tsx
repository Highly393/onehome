import { Image } from 'expo-image';
import { useState } from 'react';
import { View } from 'react-native';

import { PressableScale, Text } from '@/components/ui';
import { haptics } from '@/lib/haptics';
import { useTheme } from '@/theme/theme-provider';

import { SOCKS, useFoundSocks } from './store';

/** The pixel cat at the foot of the side menu. It asks about its sock; tap it for the count. */
export function PeekingCat() {
  const { colors, scheme } = useTheme();
  const found = useFoundSocks();
  const [asked, setAsked] = useState(false);
  const count = found?.length ?? 0;
  const line = !asked
    ? 'Mo-om?'
    : count === 0
      ? "Where's my sock?"
      : count < SOCKS.length
        ? `${count} of ${SOCKS.length} socks. Keep looking.`
        : 'All my socks. Thank you!';

  return (
    <PressableScale
      onPress={() => {
        haptics.light();
        setAsked((v) => !v);
      }}
      accessibilityLabel={`Pixel cat. ${line}`}
      scaleTo={0.95}
      style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingHorizontal: 8, paddingTop: 12 }}>
      <Image source={require('@/../assets/images/pixel/cat.png')} style={{ width: 38, height: 54 }} contentFit="contain" />
      <View
        style={{
          flexShrink: 1,
          marginBottom: 22,
          paddingHorizontal: 10,
          paddingVertical: 6,
          borderRadius: 12,
          borderBottomLeftRadius: 2,
          backgroundColor: scheme === 'dark' ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.9)',
        }}>
        <Text variant="caption" style={{ color: colors.text, fontWeight: '600' }}>
          {line}
        </Text>
      </View>
    </PressableScale>
  );
}
