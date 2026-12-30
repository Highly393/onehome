import { Image } from 'expo-image';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';

import type { SavedNeighbourhood } from './api';
import { buildingAt, centroid } from './geo';
import { planScale, renderPlan } from './plan';

const HEIGHT = 300;

/** Tap your own building on a true-scale plan of the street. */
export function BuildingPicker({ saved, onPick }: { saved: SavedNeighbourhood; onPick: (index: number) => void }) {
  const [width, setWidth] = useState(0);
  const chosen = saved.candidates[saved.pick] ?? saved.candidates[0]!;
  // Where the phone was when this was set up; the plan stays centred there.
  const you = useMemo(() => saved.at ?? centroid(saved.buildings[saved.candidates[0]!]!.p), [saved.at, saved.buildings, saved.candidates]);
  const uri = useMemo(
    () => (width ? `data:image/svg+xml;utf8,${encodeURIComponent(renderPlan(saved, chosen, you, width, HEIGHT))}` : null),
    [saved, chosen, you, width],
  );
  return (
    <Pressable
      testID="building-picker"
      accessibilityLabel="Plan of your street. Tap your building."
      onLayout={(e) => setWidth(Math.round(e.nativeEvent.layout.width))}
      onPress={(e) => {
        const index = buildingAt(saved.buildings, planScale(width, HEIGHT, you).toMap(e.nativeEvent.locationX, e.nativeEvent.locationY));
        if (index !== undefined) onPick(index);
      }}
      style={styles.frame}>
      {uri ? <Image source={{ uri }} style={StyleSheet.absoluteFill} pointerEvents="none" accessible={false} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({ frame: { height: HEIGHT, borderRadius: 16, overflow: 'hidden' } });
