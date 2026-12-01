import * as Haptics from 'expo-haptics';

/** One place for haptics: silent on web, never throws, never blocks the UI. */
function run(fn: () => Promise<unknown>) {
  if (process.env.EXPO_OS === 'web') return;
  try {
    fn().catch(() => undefined);
  } catch {
    // Haptics unavailable (tests, old devices): the visual feedback stands alone.
  }
}

export const haptics = {
  /** A value ticked past a step: segments, day picks. */
  select: () => run(() => Haptics.selectionAsync()),
  /** Something small landed: a button, a refresh. */
  light: () => run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
  /** Something meaningful committed: completing a task. */
  medium: () => run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)),
  success: () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
};
