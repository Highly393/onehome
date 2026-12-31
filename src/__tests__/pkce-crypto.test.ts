import { ensureSha256 } from '@/lib/pkce-crypto';

const mockDigest = jest.fn(async (_algorithm: string, _data: unknown) => new ArrayBuffer(32));
jest.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
  digest: (algorithm: string, data: unknown) => mockDigest(algorithm, data),
}));

const original = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
afterEach(() => Object.defineProperty(globalThis, 'crypto', original!));

test('adds SHA-256 where there is no WebCrypto, so PKCE uses S256', async () => {
  Object.defineProperty(globalThis, 'crypto', { configurable: true, writable: true, value: {} });
  ensureSha256();
  const data = new Uint8Array([1, 2, 3]);
  await globalThis.crypto.subtle.digest('SHA-256', data);
  expect(mockDigest).toHaveBeenCalledWith('SHA-256', data);
});

test('leaves a real WebCrypto alone', () => {
  const subtle = {};
  Object.defineProperty(globalThis, 'crypto', { configurable: true, writable: true, value: { subtle } });
  ensureSha256();
  expect(globalThis.crypto.subtle).toBe(subtle);
});
