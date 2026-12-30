import { Image } from 'expo-image';
import { memo, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import type { SkyPhase } from '@/features/home/day-context';

import type { SavedNeighbourhood } from './api';
import { renderNeighbourhood } from './render';

/** The real streets around home, drawn to fit whatever space it is given. */
export const NeighbourhoodView = memo(function NeighbourhoodView({ saved, phase }: { saved: SavedNeighbourhood; phase: SkyPhase }) {
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  const uri = useMemo(() => {
    if (!box?.w || !box.h) return null;
    const { svg } = renderNeighbourhood(saved, saved.candidates[saved.pick] ?? saved.candidates[0]!, phase, box.w, box.h, saved.style);
    return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
  }, [saved, phase, box]);
  return (
    <View
      testID="neighbourhood"
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      onLayout={(e) => setBox({ w: Math.round(e.nativeEvent.layout.width), h: Math.round(e.nativeEvent.layout.height) })}>
      {uri ? <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" accessible={false} /> : null}
    </View>
  );
});
