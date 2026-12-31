import AsyncStorage from '@react-native-async-storage/async-storage';

import { forgetNeighbourhood, loadNeighbourhood, NEIGHBOURHOOD_KEY } from '@/features/neighbourhood/api';
import { clearDeviceData } from '@/features/security/api';

jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('@/lib/supabase', () => ({ supabase: {} }));

const picture = JSON.stringify({ buildings: [{ p: [], h: 6 }], roads: [], candidates: [0], pick: 0 });

beforeEach(async () => {
  await AsyncStorage.clear();
});

it('keeps each account’s streets through a sign-out', async () => {
  await AsyncStorage.setItem(`${NEIGHBOURHOOD_KEY}.me`, picture);
  await clearDeviceData();
  expect(await loadNeighbourhood('me')).not.toBeNull();
});

it('shows nobody else’s streets', async () => {
  await AsyncStorage.setItem(`${NEIGHBOURHOOD_KEY}.me`, picture);
  expect(await loadNeighbourhood('someone-else')).toBeNull();
});

it('gives a picture saved before this to whoever is signed in, once', async () => {
  await AsyncStorage.setItem(NEIGHBOURHOOD_KEY, picture);
  expect(await loadNeighbourhood('me')).not.toBeNull();
  expect(await loadNeighbourhood('someone-else')).toBeNull();
});

it('forgets it when the account is deleted', async () => {
  await AsyncStorage.setItem(`${NEIGHBOURHOOD_KEY}.me`, picture);
  await forgetNeighbourhood('me');
  expect(await loadNeighbourhood('me')).toBeNull();
});
