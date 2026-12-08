import { Alert, Platform, type AlertButton } from 'react-native';

/**
 * React Native's Alert.alert does nothing in a browser, so on the web every
 * "Delete?", "Claim?" or "Sign out?" question silently swallowed the tap.
 * This shows the browser's own dialogs instead.
 *
 * - No buttons or one button: a plain message, then that button's action.
 * - A cancel button and one other: OK runs the other, Cancel runs cancel.
 * - Several choices (e.g. Take photo / Photo library / Document): each is
 *   offered in turn until one is accepted.
 */
export function webAlert(title: string, message?: string | null, buttons?: AlertButton[]): void {
  const text = message ? `${title}\n\n${message}` : title;
  const list = buttons ?? [];
  if (list.length <= 1) {
    window.alert(text);
    list[0]?.onPress?.();
    return;
  }
  const cancel = list.find((b) => b.style === 'cancel');
  const choices = list.filter((b) => b !== cancel);
  if (choices.length === 1) {
    if (window.confirm(text)) choices[0]!.onPress?.();
    else cancel?.onPress?.();
    return;
  }
  for (const choice of choices) {
    if (window.confirm(`${text}\n\n${choice.text ?? 'OK'}?`)) {
      choice.onPress?.();
      return;
    }
  }
  cancel?.onPress?.();
}

/** Call once at start-up. Does nothing on phones. */
export function installWebAlert(): void {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  Alert.alert = (title, message, buttons) => webAlert(title ?? '', message, buttons);
}
