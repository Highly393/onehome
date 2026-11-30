import { secureStorage } from '@/lib/secure-storage';

const mockStore = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async (k: string) => mockStore.get(k) ?? null),
  setItemAsync: jest.fn(async (k: string, v: string) => {
    if (v.length > 2048) throw new Error('value too large');
    mockStore.set(k, v);
  }),
  deleteItemAsync: jest.fn(async (k: string) => {
    mockStore.delete(k);
  }),
}));


describe('secureStorage', () => {
  beforeEach(() => mockStore.clear());

  it('round-trips small values', async () => {
    await secureStorage.setItem('sb-auth', 'hello');
    expect(await secureStorage.getItem('sb-auth')).toBe('hello');
  });

  it('chunks large session tokens under the SecureStore size limit', async () => {
    const big = 'x'.repeat(5000);
    await secureStorage.setItem('sb-abc-auth-token', big);
    expect(await secureStorage.getItem('sb-abc-auth-token')).toBe(big);
    expect([...mockStore.keys()].length).toBe(4); // manifest + 3 chunks
  });

  it('removes all chunks', async () => {
    await secureStorage.setItem('k', 'y'.repeat(4000));
    await secureStorage.removeItem('k');
    expect(mockStore.size).toBe(0);
    expect(await secureStorage.getItem('k')).toBeNull();
  });

  it('replaces chunked values with smaller ones cleanly', async () => {
    await secureStorage.setItem('k', 'z'.repeat(4000));
    await secureStorage.setItem('k', 'small');
    expect(await secureStorage.getItem('k')).toBe('small');
    expect(mockStore.size).toBe(1);
  });

  it('sanitises keys SecureStore would reject', async () => {
    await secureStorage.setItem('sb:auth/token', 'v');
    expect(mockStore.has('sb_auth_token')).toBe(true);
  });
});
