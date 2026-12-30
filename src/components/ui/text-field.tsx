import { useState, type ComponentRef, type Ref } from 'react';
import { fonts } from '@/theme/fonts';
import { Pressable, StyleSheet, TextInput, View, type TextInputProps } from 'react-native';

import { useTheme } from '@/theme/theme-provider';

import { Icon } from './icon';
import { Text } from './text';

export type TextFieldHandle = ComponentRef<typeof TextInput>;

export interface TextFieldProps extends Omit<TextInputProps, 'ref'> {
  ref?: Ref<TextFieldHandle>;
  label: string;
  error?: string;
  hint?: string;
  secure?: boolean;
}

export function TextField({ ref, label, error, hint, secure, style, multiline, ...rest }: TextFieldProps) {
  const { colors, radius, typography } = useTheme();
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(true);
  const borderColor = error ? colors.danger : focused ? colors.primary : colors.border;

  return (
    <View style={styles.wrap}>
      <Text variant="caption" tone="textSecondary">
        {label}
      </Text>
      <View
        style={[
          styles.field,
          { borderColor, borderRadius: radius.md, borderCurve: 'continuous', backgroundColor: colors.surface, minHeight: multiline ? 104 : 52 },
        ]}>
        <TextInput
          ref={ref}
          accessibilityLabel={label}
          placeholderTextColor={colors.textMuted}
          secureTextEntry={secure && hidden}
          multiline={multiline}
          textAlignVertical={multiline ? 'top' : 'center'}
          {...rest}
          onFocus={(e) => {
            setFocused(true);
            rest.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            rest.onBlur?.(e);
          }}
          style={[
            typography.body,
            styles.input,
            { color: colors.text, paddingTop: multiline ? 14 : 0, fontFamily: fonts.regular, fontWeight: undefined },
            style,
          ]}
        />
        {secure ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={hidden ? 'Show password' : 'Hide password'}
            hitSlop={10}
            onPress={() => setHidden((h) => !h)}
            style={styles.eye}>
            <Icon name={hidden ? 'eye-outline' : 'eye-off-outline'} color={colors.textMuted} />
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <Text variant="caption" tone="danger" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : hint ? (
        <Text variant="caption" tone="textMuted">
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6 },
  field: { borderWidth: 1, flexDirection: 'row', alignItems: 'stretch' },
  // Browsers give inputs a built-in minimum width; without minWidth 0 the eye button is pushed out of the field.
  input: { flex: 1, minWidth: 0, paddingHorizontal: 14 },
  eye: { justifyContent: 'center', paddingHorizontal: 14 },
});
