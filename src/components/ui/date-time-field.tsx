import DateTimePicker, { DateTimePickerAndroid, type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';

import { formatDate, formatTime } from '@/lib/dates';
import { useTheme } from '@/theme/theme-provider';

import { Icon } from './icon';
import { Text } from './text';

/** Date (+ optional time) picker that works on iOS and Android. */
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
  const [iosOpen, setIosOpen] = useState<'date' | 'time' | null>(null);

  const open = (which: 'date' | 'time') => {
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value,
        mode: which,
        minimumDate,
        onChange: (e: DateTimePickerEvent, d?: Date) => {
          if (e.type === 'set' && d) onChange(merge(value, d, which));
        },
      });
    } else {
      setIosOpen((cur) => (cur === which ? null : which));
    }
  };

  return (
    <View style={{ gap: 6 }}>
      <Text variant="caption" tone="textSecondary">
        {label}
      </Text>
      <View style={styles.row}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${label} date, ${formatDate(value)}`}
          onPress={() => open('date')}
          style={[styles.pill, { flex: 1.4, borderColor: iosOpen === 'date' ? colors.primary : colors.border, borderRadius: radius.md, backgroundColor: colors.surface }]}>
          <Icon name="calendar-outline" size={17} color={colors.textSecondary} />
          <Text>{formatDate(value, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</Text>
        </Pressable>
        {mode === 'datetime' ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${label} time, ${formatTime(value)}`}
            onPress={() => open('time')}
            style={[styles.pill, { flex: 1, borderColor: iosOpen === 'time' ? colors.primary : colors.border, borderRadius: radius.md, backgroundColor: colors.surface }]}>
            <Icon name="time-outline" size={17} color={colors.textSecondary} />
            <Text>{formatTime(value)}</Text>
          </Pressable>
        ) : null}
      </View>
      {Platform.OS === 'ios' && iosOpen ? (
        <DateTimePicker
          value={value}
          mode={iosOpen}
          display={iosOpen === 'date' ? 'inline' : 'spinner'}
          minimumDate={minimumDate}
          themeVariant={scheme}
          accentColor={colors.primary}
          onChange={(_e, d) => d && onChange(merge(value, d, iosOpen))}
        />
      ) : null}
    </View>
  );
}

function merge(base: Date, picked: Date, which: 'date' | 'time'): Date {
  const r = new Date(base);
  if (which === 'date') r.setFullYear(picked.getFullYear(), picked.getMonth(), picked.getDate());
  else r.setHours(picked.getHours(), picked.getMinutes(), 0, 0);
  return r;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 10 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1.5, minHeight: 50, paddingHorizontal: 12 },
});
