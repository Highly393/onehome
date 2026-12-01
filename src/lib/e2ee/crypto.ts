/**
 * End-to-end encryption primitives. Pure JavaScript (audited @noble libraries),
 * so they run the same in Expo Go, on Android and in tests.
 *
 *   seal / open       XChaCha20-Poly1305 with a 32-byte key and random 24-byte nonce.
 *   wrapKey / unwrap  Anonymous sealed box to an X25519 public key (ephemeral ECDH + HKDF).
 *
 * Everything that leaves the phone is ciphertext; keys never do (except as
 * wrapped copies that only the intended person's private key can open).
 */
import { xchacha20poly1305 } from '@noble/ciphers/chacha';
import { x25519 } from '@noble/curves/ed25519';
import { hkdf } from '@noble/hashes/hkdf';
import { sha256 } from '@noble/hashes/sha256';
import { bytesToHex, concatBytes } from '@noble/hashes/utils';

export type RandomBytes = (n: number) => Uint8Array;

let random: RandomBytes = () => {
  throw new Error('Secure randomness not configured');
};

/** Set once at start-up from expo-crypto (and from node:crypto in tests). */
export function setRandomSource(fn: RandomBytes) {
  random = fn;
}

export const randomBytes = (n: number) => random(n);

const VERSION = 1;

// Own UTF-8 codec: Hermes doesn't promise TextEncoder/TextDecoder everywhere.
export function utf8ToBytes(s: string): Uint8Array {
  const out: number[] = [];
  for (const ch of s) {
    const c = ch.codePointAt(0)!;
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return Uint8Array.from(out);
}

export function bytesToUtf8(b: Uint8Array): string {
  let s = '';
  for (let i = 0; i < b.length; ) {
    const x = b[i++]!;
    let c: number;
    if (x < 0x80) c = x;
    else if (x < 0xe0) c = ((x & 31) << 6) | (b[i++]! & 63);
    else if (x < 0xf0) c = ((x & 15) << 12) | ((b[i++]! & 63) << 6) | (b[i++]! & 63);
    else c = ((x & 7) << 18) | ((b[i++]! & 63) << 12) | ((b[i++]! & 63) << 6) | (b[i++]! & 63);
    s += String.fromCodePoint(c);
  }
  return s;
}
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function toBase64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i]!;
    const b = bytes[i + 1];
    const c = bytes[i + 2];
    out += B64[a >> 2]! + B64[((a & 3) << 4) | ((b ?? 0) >> 4)]!;
    out += b === undefined ? '=' : B64[((b & 15) << 2) | ((c ?? 0) >> 6)]!;
    out += c === undefined ? '=' : B64[c & 63]!;
  }
  return out;
}

export function fromBase64(s: string): Uint8Array {
  const clean = s.replace(/[^A-Za-z0-9+/]/g, '');
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let o = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const n = [0, 1, 2, 3].map((k) => (i + k < clean.length ? B64.indexOf(clean[i + k]!) : 0));
    const v = (n[0]! << 18) | (n[1]! << 12) | (n[2]! << 6) | n[3]!;
    if (o < out.length) out[o++] = (v >> 16) & 255;
    if (o < out.length) out[o++] = (v >> 8) & 255;
    if (o < out.length) out[o++] = v & 255;
  }
  return out;
}

export const newKey = () => randomBytes(32);

/** Encrypt bytes. `context` (e.g. the household id) is authenticated, so ciphertext can't be moved elsewhere. */
export function sealBytes(key: Uint8Array, plain: Uint8Array, context = ''): Uint8Array {
  const nonce = randomBytes(24);
  const ct = xchacha20poly1305(key, nonce, utf8ToBytes(context)).encrypt(plain);
  return concatBytes(new Uint8Array([VERSION]), nonce, ct);
}

export function openBytes(key: Uint8Array, box: Uint8Array, context = ''): Uint8Array {
  if (box[0] !== VERSION) throw new Error('Unknown encryption version');
  return xchacha20poly1305(key, box.subarray(1, 25), utf8ToBytes(context)).decrypt(box.subarray(25));
}

export function seal(key: Uint8Array, value: unknown, context = ''): string {
  return toBase64(sealBytes(key, utf8ToBytes(JSON.stringify(value)), context));
}

export function open<T = unknown>(key: Uint8Array, sealed: string, context = ''): T {
  return JSON.parse(bytesToUtf8(openBytes(key, fromBase64(sealed), context))) as T;
}

export interface KeyPair {
  publicKey: Uint8Array;
  privateKey: Uint8Array;
}

export function newKeyPair(): KeyPair {
  const privateKey = randomBytes(32);
  return { privateKey, publicKey: x25519.getPublicKey(privateKey) };
}

export const publicKeyOf = (privateKey: Uint8Array) => x25519.getPublicKey(privateKey);

function wrapKeyFor(shared: Uint8Array, ephPub: Uint8Array, recipientPub: Uint8Array) {
  return hkdf(sha256, shared, concatBytes(ephPub, recipientPub), utf8ToBytes('onehome-wrap-v1'), 32);
}

/** Lock a symmetric key so only the holder of `recipientPub`'s private key can open it. */
export function wrapKey(recipientPub: Uint8Array, key: Uint8Array): string {
  const eph = newKeyPair();
  const k = wrapKeyFor(x25519.getSharedSecret(eph.privateKey, recipientPub), eph.publicKey, recipientPub);
  return toBase64(concatBytes(eph.publicKey, sealBytes(k, key)));
}

export function unwrapKey(me: KeyPair, wrapped: string): Uint8Array {
  const raw = fromBase64(wrapped);
  const ephPub = raw.subarray(0, 32);
  const k = wrapKeyFor(x25519.getSharedSecret(me.privateKey, ephPub), ephPub, me.publicKey);
  return openBytes(k, raw.subarray(32));
}

/** A personal key for data only you should read (your food profile), derived from your private key. */
export function selfKey(privateKey: Uint8Array): Uint8Array {
  return hkdf(sha256, privateKey, undefined, utf8ToBytes('onehome-self-v1'), 32);
}

// Recovery key: 20 random characters (100 bits) people can write down.
const RC_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I/L

export function newRecoveryCode(): string {
  const bytes = randomBytes(20);
  const chars = Array.from(bytes, (b) => RC_ALPHABET[b % RC_ALPHABET.length]!).join('');
  return chars.match(/.{4}/g)!.join('-');
}

export const normaliseRecoveryCode = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, '');

function recoveryWrapKey(code: string, userId: string) {
  return hkdf(sha256, utf8ToBytes(normaliseRecoveryCode(code)), utf8ToBytes(userId), utf8ToBytes('onehome-recovery-v1'), 32);
}

/** Your private key, locked with your recovery key, safe to keep on the server. */
export function backupPrivateKey(privateKey: Uint8Array, code: string, userId: string): string {
  return toBase64(sealBytes(recoveryWrapKey(code, userId), privateKey, userId));
}

export function restorePrivateKey(backup: string, code: string, userId: string): Uint8Array {
  return openBytes(recoveryWrapKey(code, userId), fromBase64(backup), userId);
}

/** Short fingerprint for showing that two phones hold the same key. */
export const fingerprint = (publicKey: Uint8Array) => bytesToHex(sha256(publicKey)).slice(0, 12).toUpperCase();

// ---------------------------------------------------------------------------
// Text envelopes stored in the database:  oh1.<key version>.<base64>
// ---------------------------------------------------------------------------
const ENVELOPE = /^oh1\.(\d{1,6}|s)\.([A-Za-z0-9+/]+={0,2})$/;

export const isSealed = (v: unknown): v is string => typeof v === 'string' && ENVELOPE.test(v);

/** Key version an envelope was sealed with ('s' = personal key), or null for plain text. */
export function envelopeVersion(v: string): number | 's' | null {
  const m = ENVELOPE.exec(v);
  if (!m) return null;
  return m[1] === 's' ? 's' : Number(m[1]);
}

export function sealText(key: Uint8Array, version: number | 's', text: string, context = ''): string {
  return `oh1.${version}.${toBase64(sealBytes(key, utf8ToBytes(text), context))}`;
}

export function openText(key: Uint8Array, envelope: string, context = ''): string {
  const m = ENVELOPE.exec(envelope);
  if (!m) throw new Error('Not an encrypted value');
  return bytesToUtf8(openBytes(key, fromBase64(m[2]!), context));
}
