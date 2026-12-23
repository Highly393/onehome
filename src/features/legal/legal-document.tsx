import { View } from 'react-native';

import { Card, Screen, Text } from '@/components/ui';
import { useTheme } from '@/theme/theme-provider';

export interface LegalSection {
  heading: string;
  body: string[];
}

/** The privacy policy and the terms, one card per section. */
export function LegalDocument({ updated, sections }: { updated: string; sections: LegalSection[] }) {
  const { spacing } = useTheme();
  return (
    <Screen>
      <Text variant="caption" tone="textMuted">Last updated {updated}</Text>
      {sections.map((section) => (
        <Card key={section.heading} style={{ gap: spacing.sm }}>
          <Text variant="heading">{section.heading}</Text>
          <View style={{ gap: spacing.sm }}>
            {section.body.map((p) => (
              <Text key={p} tone="textSecondary">{p}</Text>
            ))}
          </View>
        </Card>
      ))}
    </Screen>
  );
}
