import * as Crypto from 'expo-crypto';

/**
 * Phones have no WebCrypto, so Supabase would fall back to sending the PKCE
 * verifier itself as the challenge ("plain"). Give it SHA-256 so sign-in links
 * use S256. Browsers already have crypto.subtle and are left alone.
 */
export function ensureSha256() {
  const g = globalThis as { crypto?: { subtle?: unknown } };
  g.crypto ??= {};
  if (g.crypto.subtle) return;
  Object.defineProperty(g.crypto, 'subtle', {
    configurable: true,
    value: { digest: (_algorithm: string, data: BufferSource) => Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, data) },
  });
}
