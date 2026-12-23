import { View } from 'react-native';

import { Icon, Text } from '@/components/ui';
import { useTheme } from '@/theme/theme-provider';

import type { MapPerson } from './family-map-view';

export type { MapPerson };

/** Maps need the phone app; the web preview shows a placeholder. */
export function FamilyMapView({ people, height }: { people: MapPerson[]; focus: string | null; onSelect: (id: string) => void; home?: { latitude: number; longitude: number } | null; height: number }) {
  const { colors } = useTheme();
  return (
    <View
      style={{
        height,
        borderRadius: 22,
        borderCurve: 'continuous',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        backgroundColor: colors.surfaceAlt,
        experimental_backgroundImage: 'linear-gradient(160deg, #DCEBDD 0%, #CFE3F2 100%)',
      }}>
      <Icon name="map" size={34} color={colors.textSecondary} />
      <Text tone="textSecondary">{people.length ? `${people.length} sharing · map opens in the app` : 'The map opens in the app'}</Text>
    </View>
  );
}
