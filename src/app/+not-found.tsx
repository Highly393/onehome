import { Redirect } from 'expo-router';

/** A mistyped or old address goes to the start, not to a developer page. */
export default function NotFound() {
  return <Redirect href="/" />;
}
