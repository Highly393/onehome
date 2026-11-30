import { View } from 'react-native';

import { Card, Icon, Screen, Text } from '@/components/ui';
import { useTheme } from '@/theme/theme-provider';

const PLANNED = [
  'Summarise the week ahead for your household',
  'Turn a message like “dentist Tuesday 4pm” into an event',
  'Suggest a fair split of chores',
  'Answer questions about your family’s plans',
];

/** OneHome AI is not active yet; this screen explains what is planned and how privacy will work. */
export default function Assistant() {
  const { colors, spacing } = useTheme();
  return (
    <Screen>
      <View style={{ alignItems: 'center', gap: 10, paddingVertical: spacing.xl }}>
        <Icon name="sparkles" size={40} color={colors.primary} />
        <Text variant="title" align="center">OneHome AI is coming later</Text>
        <Text tone="textSecondary" align="center">It isn’t switched on yet, and no household data is sent anywhere.</Text>
      </View>
      <Card style={{ gap: 12 }}>
        <Text variant="bodyStrong">What it will help with</Text>
        {PLANNED.map((p) => (
          <View key={p} style={{ flexDirection: 'row', gap: 10 }}>
            <Icon name="checkmark-circle-outline" size={18} color={colors.primary} />
            <Text style={{ flex: 1 }} tone="textSecondary">{p}</Text>
          </View>
        ))}
      </Card>
      <Card style={{ gap: 8 }}>
        <Text variant="bodyStrong">Privacy first</Text>
        <Text tone="textSecondary">
          When it launches, an admin will need to turn it on for the household, and it will only read information you can already see. Nothing about children will be shared without explicit consent.
        </Text>
      </Card>
    </Screen>
  );
}
