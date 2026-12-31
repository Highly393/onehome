import { Platform } from 'react-native';

import { buildNeighbourhood } from '@/features/neighbourhood/api';

jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('@/features/weather/device-location', () => ({
  locationAccess: jest.fn(async () => 'granted'),
  requestLocationAccess: jest.fn(async () => true),
  precisePosition: jest.fn(async () => ({ latitude: 25.2, longitude: 55.24, accuracy: 20 })),
}));

const os = Platform.OS;
afterEach(() => {
  Platform.OS = os;
});

/** What the map service is sent, when the map has nothing there. */
async function headersSent(on: typeof Platform.OS) {
  Platform.OS = on;
  const fetch = jest.fn(async (_url: string, _init: RequestInit) => ({ ok: true, json: async () => ({ elements: [] }) }));
  global.fetch = fetch as unknown as typeof global.fetch;
  await expect(buildNeighbourhood()).rejects.toThrow('no buildings');
  return Object.keys(fetch.mock.calls[0]![1].headers!);
}

describe('asking for the streets', () => {
  it('sends a browser no header the map service would refuse', async () => {
    // Safari and Firefox let a page set User-Agent, then ask permission for it first; Overpass says no.
    expect(await headersSent('web')).not.toContain('User-Agent');
  });

  it('still says who is asking from a phone', async () => {
    expect(await headersSent('ios')).toContain('User-Agent');
  });
});
