import { Image } from 'expo-image';
import { useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, useWindowDimensions, View, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, Text } from '@/components/ui';
import { PrivateModal } from '@/components/ui/private-modal';
import type { MemoryPhoto } from '@/lib/models';
import { useTheme } from '@/theme/theme-provider';

import { useMemoryPhoto } from './api';

/** One encrypted memory photo, decrypted on the phone. */
export function MemoryImage({
  photo,
  style,
  contentFit = 'cover',
}: {
  photo: Pick<MemoryPhoto, 'path' | 'key_version' | 'household_id'>;
  style?: ViewStyle;
  contentFit?: 'cover' | 'contain';
}) {
  const { colors } = useTheme();
  const uri = useMemoryPhoto(photo);
  return (
    <View style={[{ backgroundColor: contentFit === 'contain' ? 'transparent' : colors.surfaceAlt, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }, style]}>
      {uri.data ? (
        <Image source={{ uri: uri.data }} style={{ width: '100%', height: '100%' }} contentFit={contentFit} transition={150} accessibilityIgnoresInvertColors />
      ) : uri.error ? (
        <Icon name="image-outline" size={24} color={colors.textMuted} />
      ) : (
        <ActivityIndicator color={contentFit === 'contain' ? '#FFFFFF' : colors.primary} />
      )}
    </View>
  );
}

/** Cover for a memory card: one big photo, or one big plus two small. */
export function MemoryCover({ photos, height = 190 }: { photos: MemoryPhoto[]; height?: number }) {
  const { colors, radius } = useTheme();
  const [first, second, third] = photos;
  if (!first) {
    return (
      <View style={{ height, borderRadius: radius.md, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="images-outline" size={30} color={colors.textMuted} />
      </View>
    );
  }
  if (!second || !third) return <MemoryImage photo={first} style={{ height, borderRadius: radius.md }} />;
  return (
    <View style={{ height, flexDirection: 'row', gap: 3, borderRadius: radius.md, overflow: 'hidden' }}>
      <MemoryImage photo={first} style={{ flex: 2 }} />
      <View style={{ flex: 1, gap: 3 }}>
        <MemoryImage photo={second} style={{ flex: 1 }} />
        <View style={{ flex: 1 }}>
          <MemoryImage photo={third} style={{ flex: 1 }} />
          {photos.length > 3 ? (
            <View style={{ position: 'absolute', inset: 0, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' }}>
              <Text variant="heading" style={{ color: '#FFFFFF' }}>+{photos.length - 3}</Text>
            </View>
          ) : null}
        </View>
      </View>
    </View>
  );
}

/** Three-across photo grid; tapping a photo opens the full-screen viewer. */
export function PhotoGrid({ photos, onOpen }: { photos: MemoryPhoto[]; onOpen: (index: number) => void }) {
  const { radius } = useTheme();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
      {photos.map((p, i) => (
        <Pressable
          key={p.id}
          onPress={() => onOpen(i)}
          accessibilityRole="imagebutton"
          accessibilityLabel={`Photo ${i + 1} of ${photos.length}, tap to view`}
          style={{ width: '32.5%', aspectRatio: 1 }}>
          <MemoryImage photo={p} style={{ flex: 1, borderRadius: radius.sm }} />
        </Pressable>
      ))}
    </View>
  );
}

/** Full-screen, swipeable photo viewer. */
export function PhotoViewer({ photos, index, onClose }: { photos: MemoryPhoto[]; index: number | null; onClose: () => void }) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [current, setCurrent] = useState(0);
  const open = index !== null;

  return (
    <PrivateModal visible={open} transparent animationType="fade" onRequestClose={onClose} onShow={() => setCurrent(index ?? 0)} supportedOrientations={['portrait', 'landscape']}>
      <View style={{ flex: 1, backgroundColor: 'black' }}>
        {open ? (
          <FlatList
            data={photos}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            initialScrollIndex={index}
            getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
            keyExtractor={(p) => p.id}
            // onScroll, not onMomentumScrollEnd, which browsers never send.
            onScroll={(e) => setCurrent(Math.round(e.nativeEvent.contentOffset.x / width))}
            scrollEventThrottle={100}
            renderItem={({ item }) => <MemoryImage photo={item} contentFit="contain" style={{ width, height }} />}
          />
        ) : null}
        <View style={{ position: 'absolute', top: insets.top + 12, left: 16, right: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text variant="caption" style={{ color: '#FFFFFF', fontVariant: ['tabular-nums'] }}>
            {photos.length > 1 ? `${current + 1} of ${photos.length}` : ''}
          </Text>
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close photo"
            hitSlop={12}
            style={{ backgroundColor: 'rgba(0,0,0,0.5)', borderRadius: 20, padding: 8 }}>
            <Icon name="close" size={24} color="#FFFFFF" />
          </Pressable>
        </View>
      </View>
    </PrivateModal>
  );
}
