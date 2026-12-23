import { render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { StyleSheet } from 'react-native';

import { Avatar, Card, Text } from '@/components/ui';
import { ThemeProvider } from '@/theme/theme-provider';

jest.mock('expo-haptics', () => ({ selectionAsync: jest.fn(async () => undefined) }));

const wrap = async (ui: ReactNode) => render(<ThemeProvider>{ui}</ThemeProvider>);
const styleOf = (text: string) => StyleSheet.flatten(screen.getByText(text).props.style);

describe('text is never cut off', () => {
  it('scales the line height when only the size changes', async () => {
    await wrap(
      <Text variant="bodyStrong" style={{ fontSize: 22 }}>
        Abu Dhabi
      </Text>,
    );
    expect(styleOf('Abu Dhabi').lineHeight).toBeGreaterThanOrEqual(30);
  });

  it('keeps a line height the caller chose, and the variant’s own', async () => {
    await wrap(
      <>
        <Text style={{ fontSize: 40, lineHeight: 44 }}>chosen</Text>
        <Text>plain</Text>
      </>,
    );
    expect(styleOf('chosen').lineHeight).toBe(44);
    expect(styleOf('plain').lineHeight).toBe(21);
  });

  it('fits the initial in a large avatar', async () => {
    await wrap(<Avatar name="Bbb" size={58} />);
    expect(styleOf('B').lineHeight).toBeGreaterThan(styleOf('B').fontSize * 1.3);
  });
});

it('a tappable card passes flex to its touch target', async () => {
  await wrap(
    <Card style={{ flex: 1, gap: 4 }} onPress={jest.fn()} accessibilityLabel="Lists">
      <Text>x</Text>
    </Card>,
  );
  expect(StyleSheet.flatten(screen.getByRole('button', { name: 'Lists' }).props.style)).toMatchObject({ flex: 1 });
});
