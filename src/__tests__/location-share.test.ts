import * as Location from 'expo-location';

import { LocationPermissionDenied, readPosition } from '@/features/location/api';

jest.mock('expo-location', () => ({
  Accuracy: { Balanced: 3 },
  requestForegroundPermissionsAsync: jest.fn(),
  getForegroundPermissionsAsync: jest.fn(),
  hasServicesEnabledAsync: jest.fn(),
  getLastKnownPositionAsync: jest.fn(),
  getCurrentPositionAsync: jest.fn(),
}));

const L = jest.mocked(Location);
const at = (latitude: number) => ({ timestamp: 0, coords: { latitude, longitude: 54 } }) as Location.LocationObject;

beforeEach(() => {
  jest.useFakeTimers();
  jest.resetAllMocks();
  L.requestForegroundPermissionsAsync.mockResolvedValue({ status: 'granted' } as Location.LocationPermissionResponse);
  L.hasServicesEnabledAsync.mockResolvedValue(true);
  L.getLastKnownPositionAsync.mockResolvedValue(null);
});
afterEach(() => jest.useRealTimers());

it('uses a recent position straight away', async () => {
  L.getLastKnownPositionAsync.mockResolvedValue(at(24));
  await expect(readPosition(true)).resolves.toEqual(at(24));
  expect(L.getCurrentPositionAsync).not.toHaveBeenCalled();
});

it('falls back to an older position when a new one never comes', async () => {
  L.getCurrentPositionAsync.mockReturnValue(new Promise(() => undefined));
  L.getLastKnownPositionAsync.mockResolvedValueOnce(null).mockResolvedValueOnce(at(25));
  const pos = readPosition(true);
  await jest.advanceTimersByTimeAsync(12_000);
  await expect(pos).resolves.toEqual(at(25));
});

it('gives up with a clear message instead of waiting forever', async () => {
  L.getCurrentPositionAsync.mockReturnValue(new Promise(() => undefined));
  const failed = expect(readPosition(true)).rejects.toThrow('couldn’t find where you are');
  await jest.advanceTimersByTimeAsync(12_000);
  await failed;
});

it('says when permission or Location Services are off', async () => {
  L.hasServicesEnabledAsync.mockResolvedValue(false);
  await expect(readPosition(true)).rejects.toThrow('Location Services are off');
  L.requestForegroundPermissionsAsync.mockResolvedValue({ status: 'denied' } as Location.LocationPermissionResponse);
  await expect(readPosition(true)).rejects.toBeInstanceOf(LocationPermissionDenied);
});
