import { View } from 'react-native';

import { Card, Chip, ChipRow, DotField, ListRow, Screen, Segmented, SwitchRow, Text, useToast, Wash } from '@/components/ui';
import { skyGradients, type SkyPhase } from '@/features/home/day-context';
import { useCurrentHousehold } from '@/features/household/household-provider';
import { useNeighbourhood, useNeighbourhoodActions } from '@/features/neighbourhood/api';
import { BuildingPicker } from '@/features/neighbourhood/building-picker';
import type { HomeKind } from '@/features/neighbourhood/geo';
import { NeighbourhoodView } from '@/features/neighbourhood/neighbourhood-view';
import { useLocalWeather, useLocationAccess, useWeather } from '@/features/weather/api';
import { useSkyEffect } from '@/features/weather/use-sky-effect';
import { WeatherEffects } from '@/features/weather/weather-effects';
import { APPEARANCE_MODES, SKY_CHOICES, WEATHER_CHOICES, weatherEffect, weatherGradients, type WeatherEffect } from '@/theme/ambient';
import { fonts } from '@/theme/fonts';
import { useAppearance, useTheme } from '@/theme/theme-provider';

const PHASE_WORDS: Record<SkyPhase, string> = { dawn: 'Sunrise', day: 'Daytime', dusk: 'Sunset', night: 'Night' };
const EFFECT_WORDS: Record<WeatherEffect, string> = {
  none: 'Cloudy',
  clear: 'Clear skies',
  rain: 'Rain',
  storm: 'Thunderstorm',
  snow: 'Snow',
  heat: 'Hot day',
  humid: 'Humid',
  fog: 'Fog',
};

const MODE_NOTES = {
  sky: 'Colours follow the sky: warm at sunrise, bright by day, rosy at sunset and dark at night.',
  system: 'Light or dark, the same as your phone.',
  light: 'Always light.',
  dark: 'Always dark.',
} as const;

export default function AppearanceScreen() {
  const { spacing, radius, phase } = useTheme();
  const { mode, setMode, effects, setEffects, weather, setWeather, sky: skyChoice, setSky } = useAppearance();
  const household = useCurrentHousehold();
  const forecast = useWeather(household.timezone);
  const access = useLocationAccess();
  const askLocation = useLocalWeather();
  const live = weatherEffect(forecast.data?.weather);
  const shown = useSkyEffect(household.timezone);
  const sky = { ...skyGradients[phase], ...weatherGradients[shown]?.[phase === 'night' ? 'night' : 'day'] };

  const caption =
    weather !== 'live'
      ? `${EFFECT_WORDS[weather]}, picked by you`
      : forecast.data
        ? `${EFFECT_WORDS[live]} in ${forecast.data.place}${effects ? '' : ' (effects off)'}`
        : 'Waiting for the forecast';

  const locationNote =
    access.data === 'granted'
      ? `On. Live weather is for ${forecast.data?.place ?? 'where you are'}.`
      : access.data === 'denied'
        ? 'Location is blocked. Turn it on for OneHome in your phone or browser settings to get weather where you are.'
        : access.data === 'unavailable'
          ? 'This browser can’t share location, so live weather uses your household’s home city.'
          : `Live weather uses ${forecast.data?.place ?? 'your household’s home city'} until you allow location.`;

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
          {caption}
        </Text>
      </View>

      <Card style={{ gap: spacing.md }}>
        <Text variant="heading">Colours</Text>
        <Segmented options={APPEARANCE_MODES} value={mode} onChange={setMode} />
        <Text variant="caption" tone="textSecondary">
          {MODE_NOTES[mode]}
        </Text>
      </Card>

      <View style={{ gap: spacing.sm }}>
        <Text variant="overline" tone="textSecondary">
          Weather
        </Text>
        <ChipRow>
          {WEATHER_CHOICES.map((c) => (
            <Chip key={c.value} label={c.label} icon={c.value === 'live' ? 'radio-button-on' : undefined} selected={weather === c.value} onPress={() => setWeather(c.value)} />
          ))}
        </ChipRow>
        <Text variant="caption" tone="textMuted">
          Live follows the real forecast. Pick any other and it stays on this device until you change it. It shows across the whole app.
        </Text>
      </View>

      <View style={{ gap: spacing.sm }}>
        <Text variant="overline" tone="textSecondary">
          Time of day
        </Text>
        <ChipRow>
          {SKY_CHOICES.map((c) => (
            <Chip key={c.value} label={c.label} icon={c.value === 'live' ? 'radio-button-on' : undefined} selected={skyChoice === c.value} onPress={() => setSky(c.value)} />
          ))}
        </ChipRow>
        <Text variant="caption" tone="textMuted">
          Live follows the clock. Pick a time of day to keep its sky and colours.
        </Text>
      </View>

      {weather === 'live' ? (
        <Card style={{ paddingVertical: 4 }}>
          <SwitchRow
            title="Live weather effects"
            subtitle="Rain, snow, sunshine, stars, heat or haze across the app when the forecast says so"
            value={effects}
            onChange={setEffects}
          />
        </Card>
      ) : null}

      <Card style={{ paddingVertical: 0 }}>
        <ListRow
          icon="locate"
          title={access.data === 'granted' ? 'Using your location' : 'Use my location'}
          subtitle={locationNote}
          onPress={access.data === 'granted' || access.data === 'unavailable' ? undefined : () => askLocation.mutate()}
        />
      </Card>

      <NeighbourhoodCard />

      <Text variant="caption" tone="textMuted">
        Only your rough area (about 1 km) is sent, to Open-Meteo, to get the forecast. If Reduce Motion is on, effects stay still.
      </Text>
    </Screen>
  );
}

const HOME_STYLES: { label: string; value?: HomeKind }[] = [
  { label: 'Auto' },
  { label: 'House', value: 'house' },
  { label: 'Villa', value: 'villa' },
  { label: 'Townhouse', value: 'townhouse' },
  { label: 'Apartment', value: 'flats' },
];

/** Home's picture drawn from the real streets, for people who want it. */
function NeighbourhoodCard() {
  const { spacing, radius, phase } = useTheme();
  const toast = useToast();
  const saved = useNeighbourhood().data;
  const { turnOn, turnOff, chooseHouse, setStyle } = useNeighbourhoodActions();
  const toggle = (on: boolean) => {
    if (turnOn.isPending) return;
    if (on) turnOn.mutate(undefined, { onError: (e) => toast.error(e) });
    else turnOff.mutate();
  };
  return (
    <Card style={{ gap: spacing.md }}>
      <SwitchRow
        title="My neighbourhood on Home"
        subtitle={turnOn.isPending ? 'Finding your streets…' : 'Turn this on while you’re at home'}
        value={!!saved || turnOn.isPending}
        onChange={toggle}
      />
      {saved ? (
        <>
          <View style={{ height: 320, borderRadius: radius.lg, overflow: 'hidden' }} accessible accessibilityLabel="Your streets, with your house marked">
            <NeighbourhoodView saved={saved} phase={phase} />
          </View>
          <Text variant="caption" tone="textSecondary">
            Your home is
          </Text>
          <ChipRow>
            {HOME_STYLES.map((s) => (
              <Chip key={s.label} label={s.label} selected={saved.style === s.value} onPress={() => setStyle.mutate({ saved, style: s.value })} />
            ))}
          </ChipRow>
          <Text variant="caption" tone="textSecondary">
            Tap your building. The blue dot is where you were.
          </Text>
          <BuildingPicker saved={saved} onPick={(index) => chooseHouse.mutate({ saved, index })} />
        </>
      ) : null}
      <Text variant="caption" tone="textMuted">
        Buildings and roads © OpenStreetMap contributors. Only a rough area (about 500 m) is sent to get them. Your house is picked out on this device and the picture stays on it. Only what the map has is shown.
      </Text>
    </Card>
  );
}
