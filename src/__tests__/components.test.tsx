import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { StyleSheet } from 'react-native';

import { Button, EmptyState, TextField } from '@/components/ui';
import { ThemeProvider } from '@/theme/theme-provider';

jest.mock('expo-haptics', () => ({ selectionAsync: jest.fn(async () => undefined) }));

const wrap = async (ui: ReactNode) => render(<ThemeProvider>{ui}</ThemeProvider>);

describe('Button', () => {
  it('fires onPress with an accessible label', async () => {
    const onPress = jest.fn();
    await wrap(<Button label="Save" onPress={onPress} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('does not fire while loading', async () => {
    const onPress = jest.fn();
    await wrap(<Button label="Save" onPress={onPress} loading />);
    await fireEvent.press(screen.getByRole('button'));
    expect(onPress).not.toHaveBeenCalled();
  });
});

describe('TextField', () => {
  it('shows validation errors and forwards text', async () => {
    const onChange = jest.fn();
    await wrap(<TextField label="Email" value="" onChangeText={onChange} error="Enter a valid email address" />);
    expect(screen.getByText('Enter a valid email address')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Email'), 'a@b.co');
    expect(onChange).toHaveBeenCalledWith('a@b.co');
  });

  it('toggles password visibility', async () => {
    await wrap(<TextField label="Password" value="secret1" secure />);
    expect(screen.getByLabelText('Password').props.secureTextEntry).toBe(true);
    await fireEvent.press(screen.getByRole('button', { name: 'Show password' }));
    expect(screen.getByLabelText('Password').props.secureTextEntry).toBe(false);
  });

  it('lets the input shrink, so the eye button stays inside the field on narrow browsers', async () => {
    await wrap(<TextField label="Password" value="secret1" secure />);
    expect(StyleSheet.flatten(screen.getByLabelText('Password').props.style).minWidth).toBe(0);
  });
});

describe('EmptyState', () => {
  it('renders its action', async () => {
    const onAction = jest.fn();
    await wrap(<EmptyState icon="cart-outline" title="No lists yet" actionLabel="New list" onAction={onAction} />);
    await fireEvent.press(screen.getByRole('button', { name: 'New list' }));
    expect(onAction).toHaveBeenCalled();
  });
});
