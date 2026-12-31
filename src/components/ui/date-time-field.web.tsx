import { createElement, type ChangeEvent } from 'react';
import { View } from 'react-native';

import { dayKey } from '@/lib/dates';
import { useTheme } from '@/theme/theme-provider';

import { Text } from './text';

/** The phone pickers don't exist in a browser, which has its own. */
export function DateTimeField({
  label,
  value,
  onChange,
  mode = 'datetime',
  minimumDate,
}: {
  label: string;
  value: Date;
  onChange: (d: Date) => void;
  mode?: 'date' | 'datetime';
  minimumDate?: Date;
}) {
  const { colors, radius, scheme } = useTheme();
  const time = `${String(value.getHours()).padStart(2, '0')}:${String(value.getMinutes()).padStart(2, '0')}`;

  const input = (type: 'date' | 'time', text: string) =>
    createElement('input', {
      type,
      value: text,
      min: type === 'date' && minimumDate ? dayKey(minimumDate) : undefined,
      'aria-label': `${label} ${type}`,
      onChange: (e: ChangeEvent<HTMLInputElement>) => {
        // Empty while a part of it is still being typed.
        const parts = e.target.value.split(type === 'date' ? '-' : ':').map(Number);
        if (!e.target.value || parts.some(Number.isNaN)) return;
        const next = new Date(value);
        if (type === 'date') {
          if (parts[0]! < 1900) return;
          next.setFullYear(parts[0]!, parts[1]! - 1, parts[2]!);
        } else next.setHours(parts[0]!, parts[1]!, 0, 0);
        onChange(next);
      },
      style: {
        flex: type === 'date' ? 1.4 : 1,
        minWidth: 0,
        minHeight: 50,
        boxSizing: 'border-box',
        padding: '0 12px',
        font: 'inherit',
        fontSize: 16,
        color: colors.text,
        colorScheme: scheme,
        backgroundColor: colors.surface,
        border: `1.5px solid ${colors.border}`,
        borderRadius: radius.md,
      },
    });

  return (
    <View style={{ gap: 6 }}>
      <Text variant="caption" tone="textSecondary">
        {label}
      </Text>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {input('date', dayKey(value))}
        {mode === 'datetime' ? input('time', time) : null}
      </View>
    </View>
  );
}
