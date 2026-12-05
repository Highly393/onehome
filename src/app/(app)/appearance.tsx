import { useEffect } from 'react';
import { View } from 'react-native';

import { Card, Chip, ChipRow, DotField, Screen, Segmented, SwitchRow, Text, Wash } from '@/components/ui';
import { skyGradients, type SkyPhase } from '@/features/home/day-context';
import { useCurrentHousehold } from '@/features/household/household-provider';
import { useWeather } from '@/features/weather/api';
import { WeatherEffects } from '@/features/weather/weather-effects';
import { APPEARANCE_MODES, PREVIEW_EFFECTS, weatherEffect, weatherGradients, type WeatherEffect } from '@/theme/ambient';
import { fonts } from '@/theme/fonts';
import { useAppearance, useTheme } from '@/theme/theme-provider';

const PHASE_WORDS: Record<SkyPhase, string> = { dawn: 'Sunrise', day: 'Daytime', dusk: 'Sunset', night: 'Night' };
const EFFECT_WORDS: Record<WeatherEffect, string> = {
  none: 'Clear skies',
  rain: 'Rain',
  storm: 'Thunderstorm',
  snow: 'Snow',
  heat: 'Hot day',
  humid: 'Humid',
  fog: 'Fog',
};

const MODE_NOTES = {
  sky: 'Colours follow the sky outside: warm at sunrise, bright by day, rosy at sunset and dark at night.',
  system: 'Light or dark, the same as your phone.',
  light: 'Always light.',
  dark: 'Always dark.',
} as const;

export default function AppearanceScreen() {
  const { spacing, radius, phase } = useTheme();
  const { mode, setMode, effects, setEffects, preview, setPreview } = useAppearance();
  const household = useCurrentHousehold();
  const forecast = useWeather(household.timezone);
  const live = weatherEffect(forecast.data?.weather);
  const shown = preview ?? live;
  const sky = { ...skyGradients[phase], ...weatherGradients[shown]?.[phase === 'night' ? 'night' : 'day'] };

  // A preview is only for this screen.
  useEffect(() => () => setPreview(null), [setPreview]);

  return (
    <Screen>
      <View
        style={{ height: 150, borderRadius: radius.xl, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: sky.base, padding: spacing.xl, justifyContent: 'flex-end' }}
        accessibilityLabel={`${PHASE_WORDS[phase]}, ${EFFECT_WORDS[shown]}`}>
        <Wash gradient={sky.gradient} />
        <DotField color="rgba(255,255,255,0.16)" pitch={11} dot={2} />
        <WeatherEffects effect={shown} variant="card" />
        <Text style={{ color: '#FFFFFF', fontFamily: fonts.dot, fontSize: 30, lineHeight: 34 }}>{PHASE_WORDS[phase]}</Text>
        <Text variant="caption" style={{ color: 'rgba(255,255,255,0.9)' }}>
          {preview ? `Previewing ${EFFECT_WORDS[preview].toLowerCase()}` : forecast.data ? `${EFFECT_WORDS[live]} in ${forecast.data.place}` : 'Waiting for the forecast'}
        </Text>
      </View>

      <Card style={{ gap: spacing.md }}>
        <Text variant="heading">Colours</Text>
        <Segmented options={APPEARANCE_MODES} value={mode} onChange={setMode} />
        <Text variant="caption" tone="textSecondary">
          {MODE_NOTES[mode]}
        </Text>
      </Card>

      <Card style={{ paddingVertical: 4 }}>
        <SwitchRow
          title="Weather effects"
          subtitle="Light rain, snow, heat glow or haze across the app when the forecast says so"
          value={effects}
          onChange={setEffects}
        />
      </Card>

      <View style={{ gap: spacing.sm }}>
        <Text variant="overline" tone="textSecondary">
          Try an effect
        </Text>
        <ChipRow>
          <Chip label="Live" icon="radio-button-on" selected={!preview} onPress={() => setPreview(null)} />
          {PREVIEW_EFFECTS.map((e) => (
            <Chip key={e.value} label={e.label} selected={preview === e.value} onPress={() => setPreview(preview === e.value ? null : e.value)} />
          ))}
        </ChipRow>
        <Text variant="caption" tone="textMuted">
          Previews last until you leave this screen. If Reduce Motion is on in your phone’s settings, effects stay still.
        </Text>
      </View>
    </Screen>
  );
}
