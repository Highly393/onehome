import { View } from 'react-native';

import { Card, Screen, Text } from '@/components/ui';
import { PRIVACY_UPDATED, privacyPolicy } from '@/features/legal/privacy-policy';
import { useTheme } from '@/theme/theme-provider';

export default function PrivacyPolicy() {
  const { spacing } = useTheme();
  return (
    <Screen>
      <Text variant="caption" tone="textMuted">Last updated {PRIVACY_UPDATED}</Text>
      {privacyPolicy.map((section) => (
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
