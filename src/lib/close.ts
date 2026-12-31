import { router } from 'expo-router';

/** Leaves a form. Opened by a link or after a reload there is nothing to go back to. */
export function close(): void {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}
