/**
 * Saves a photo without the details a camera hides inside it: where and when it
 * was taken, the phone's model and serial number, editing history and thumbnails.
 *
 * Works on the bytes themselves, so it behaves the same on iPhone, Android and
 * the web, and never recompresses the picture. Only what's needed to draw the
 * photo properly is kept: its rotation and its colour profile.
 */

const ascii = (b: Uint8Array, at: number, length: number) => String.fromCharCode(...b.subarray(at, at + length));
const u16 = (b: Uint8Array, at: number) => (b[at]! << 8) | b[at + 1]!;
const u32 = (b: Uint8Array, at: number) => ((b[at]! << 24) | (b[at + 1]! << 16) | (b[at + 2]! << 8) | b[at + 3]!) >>> 0;
const u32le = (b: Uint8Array, at: number) => (b[at]! | (b[at + 1]! << 8) | (b[at + 2]! << 16) | (b[at + 3]! << 24)) >>> 0;

class BadPhoto extends Error {
  constructor() {
    super('That photo couldn’t be prepared for sharing. Try saving it as a JPEG first.');
  }
}

function join(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** The rotation (1 to 8) in a TIFF-style details block, or 1. */
function orientationOf(tiff: Uint8Array): number {
  if (tiff.length < 14) return 1;
  const little = ascii(tiff, 0, 2) === 'II';
  const n16 = (at: number) => (at + 2 > tiff.length ? 0 : little ? tiff[at]! | (tiff[at + 1]! << 8) : u16(tiff, at));
  const n32 = (at: number) => (at + 4 > tiff.length ? 0 : little ? u32le(tiff, at) : u32(tiff, at));
  const ifd = n32(4);
  const count = n16(ifd);
  for (let i = 0; i < count; i++) {
    const entry = ifd + 2 + i * 12;
    if (entry + 12 > tiff.length) break;
    if (n16(entry) !== 0x0112) continue;
    const value = n16(entry + 8);
    return value >= 1 && value <= 8 ? value : 1;
  }
  return 1;
}

/** A details block holding the rotation and nothing else. */
const orientationTiff = (orientation: number) =>
  Uint8Array.of(0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, orientation, 0, 0, 0, 0, 0, 0);

const EXIF = Uint8Array.of(0x45, 0x78, 0x69, 0x66, 0, 0);

function cleanJpeg(b: Uint8Array): Uint8Array {
  const kept: Uint8Array[] = [];
  let orientation = 1;
  let at = 2;
  for (;;) {
    if (at + 2 > b.length || b[at] !== 0xff) throw new BadPhoto();
    const marker = b[at + 1]!;
    if (marker === 0xff) {
      at++; // padding
      continue;
    }
    if (marker === 0xd9) {
      // The end of the picture. Phones hide more after it (a short video, a second photo): drop that.
      kept.push(b.subarray(at, at + 2));
      break;
    }
    if (at + 4 > b.length) throw new BadPhoto();
    const end = at + 2 + u16(b, at + 2);
    if (end > b.length || end < at + 4) throw new BadPhoto();
    const segment = b.subarray(at, end);
    if (marker === 0xda) {
      // Picture data runs until the next real marker.
      let next = end;
      for (;;) {
        next = b.indexOf(0xff, next);
        if (next < 0 || next + 1 >= b.length) {
          // A cut-off photo still shows what it has.
          next = b.length;
          break;
        }
        const m = b[next + 1]!;
        if (m !== 0 && m !== 0xff && !(m >= 0xd0 && m <= 0xd7)) break;
        next += m === 0xff ? 1 : 2;
      }
      kept.push(b.subarray(at, next));
      if (next === b.length) break;
      at = next;
      continue;
    }
    const app = marker >= 0xe0 && marker <= 0xef;
    if (marker === 0xe1 && ascii(segment, 4, 4) === 'Exif') orientation = orientationOf(segment.subarray(10));
    const wanted =
      (!app && marker !== 0xfe) || // everything that draws the picture, but not comments
      (marker === 0xe2 && ascii(segment, 4, 11) === 'ICC_PROFILE') ||
      (marker === 0xee && ascii(segment, 4, 5) === 'Adobe');
    if (wanted) kept.push(segment);
    at = end;
  }
  const head = [b.subarray(0, 2)];
  if (orientation !== 1) {
    const tiff = orientationTiff(orientation);
    const size = 2 + EXIF.length + tiff.length;
    head.push(Uint8Array.of(0xff, 0xe1, size >> 8, size & 0xff), EXIF, tiff);
  }
  return join([...head, ...kept]);
}

const PNG_KEEP = new Set(['IHDR', 'PLTE', 'IDAT', 'IEND', 'tRNS', 'iCCP', 'sRGB', 'gAMA', 'cHRM', 'cICP', 'sBIT', 'bKGD', 'pHYs', 'acTL', 'fcTL', 'fdAT']);

function crc32(b: Uint8Array): number {
  let crc = ~0;
  for (const byte of b) {
    crc ^= byte;
    for (let k = 0; k < 8; k++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return ~crc >>> 0;
}

function pngOrientation(orientation: number): Uint8Array {
  const tiff = orientationTiff(orientation);
  const named = join([Uint8Array.of(0x65, 0x58, 0x49, 0x66), tiff]);
  const crc = crc32(named);
  return join([Uint8Array.of(0, 0, 0, tiff.length), named, Uint8Array.of(crc >>> 24, (crc >> 16) & 0xff, (crc >> 8) & 0xff, crc & 0xff)]);
}

function cleanPng(b: Uint8Array): Uint8Array {
  const kept = [b.subarray(0, 8)];
  let orientation = 1;
  for (let at = 8; ; ) {
    if (at + 12 > b.length) throw new BadPhoto();
    const type = ascii(b, at + 4, 4);
    const end = at + 12 + u32(b, at);
    if (end > b.length) throw new BadPhoto();
    if (type === 'eXIf') orientation = orientationOf(b.subarray(at + 8, end - 4));
    // Straight after the header: some readers ignore it once the picture has started.
    if (type === 'IEND' && orientation !== 1) kept.splice(2, 0, pngOrientation(orientation));
    if (PNG_KEEP.has(type)) kept.push(b.subarray(at, end));
    if (type === 'IEND') return join(kept);
    at = end;
  }
}

const WEBP_KEEP = new Set(['VP8 ', 'VP8L', 'VP8X', 'ALPH', 'ANIM', 'ANMF', 'ICCP']);

function cleanWebp(b: Uint8Array): Uint8Array {
  const kept: Uint8Array[] = [];
  let orientation = 1;
  let header: Uint8Array | null = null;
  const stop = Math.min(b.length, 8 + u32le(b, 4));
  for (let at = 12; at + 8 <= stop; ) {
    const size = u32le(b, at + 4);
    const end = at + 8 + size + (size % 2);
    if (at + 8 + size > b.length) throw new BadPhoto();
    const type = ascii(b, at, 4);
    if (WEBP_KEEP.has(type)) {
      const chunk = b.slice(at, Math.min(end, b.length));
      if (type === 'VP8X') {
        chunk[8] = chunk[8]! & ~0x0c; // no longer has camera details
        header = chunk;
      }
      kept.push(chunk);
    } else if (type === 'EXIF') {
      const named = ascii(b, at + 8, 4) === 'Exif';
      orientation = orientationOf(b.subarray(at + 8 + (named ? 6 : 0), at + 8 + size));
    }
    at = end;
  }
  if (!kept.length) throw new BadPhoto();
  if (header && orientation !== 1) {
    const tiff = orientationTiff(orientation);
    header[8] = header[8]! | 0x08;
    kept.push(Uint8Array.of(0x45, 0x58, 0x49, 0x46, tiff.length, 0, 0, 0), tiff);
  }
  const body = join(kept);
  const head = b.slice(0, 12);
  const size = body.length + 4;
  head.set([size & 0xff, (size >> 8) & 0xff, (size >> 16) & 0xff, (size >>> 24) & 0xff], 4);
  return join([head, body]);
}

interface Box {
  type: string;
  start: number;
  /** Where its contents begin. */
  body: number;
  end: number;
}

function boxes(b: Uint8Array, from: number, to: number): Box[] {
  const out: Box[] = [];
  for (let at = from; at + 8 <= to; ) {
    let size = u32(b, at);
    let head = 8;
    if (size === 1) {
      if (at + 16 > to) throw new BadPhoto();
      size = u32(b, at + 8) * 2 ** 32 + u32(b, at + 12);
      head = 16;
    } else if (size === 0) size = to - at;
    if (size < head || at + size > to) throw new BadPhoto();
    out.push({ type: ascii(b, at + 4, 4), start: at, body: at + head, end: at + size });
    at += size;
  }
  return out;
}

/**
 * HEIC and AVIF keep an index of where everything sits, so moving bytes would
 * break the file. Their details are overwritten in place instead. Rotation is
 * stored separately in these and isn't touched.
 */
function cleanHeif(b: Uint8Array): Uint8Array {
  const out = b.slice();
  const meta = boxes(b, 0, b.length).find((x) => x.type === 'meta');
  if (!meta) throw new BadPhoto();
  const inside = boxes(b, meta.body + 4, meta.end);
  const iinf = inside.find((x) => x.type === 'iinf');
  const iloc = inside.find((x) => x.type === 'iloc');
  if (!iinf || !iloc) throw new BadPhoto();

  const details = new Map<number, string>();
  for (const infe of boxes(b, iinf.body + (b[iinf.body] === 0 ? 6 : 8), iinf.end)) {
    const version = b[infe.body]!;
    if (infe.type !== 'infe' || version < 2) throw new BadPhoto();
    const wide = version > 2;
    const id = wide ? u32(b, infe.body + 4) : u16(b, infe.body + 4);
    const type = ascii(b, infe.body + (wide ? 10 : 8), 4);
    if (type === 'Exif' || type === 'mime' || type === 'uri ') details.set(id, type);
  }
  if (!details.size) return out;

  const version = b[iloc.body]!;
  if (version > 2) throw new BadPhoto();
  const idat = inside.find((x) => x.type === 'idat');
  let at = iloc.body + 4;
  const number = (size: number) => {
    if (at + size > iloc.end) throw new BadPhoto();
    let v = 0;
    for (let i = 0; i < size; i++) v = v * 256 + b[at++]!;
    return v;
  };
  const sizes = number(2);
  const [offsetSize, lengthSize, baseSize, indexSize] = [sizes >> 12, (sizes >> 8) & 15, (sizes >> 4) & 15, version ? sizes & 15 : 0];
  for (let left = number(version === 2 ? 4 : 2); left > 0; left--) {
    const id = number(version === 2 ? 4 : 2);
    const method = version ? number(2) & 15 : 0;
    number(2);
    const base = number(baseSize!);
    for (let extents = number(2); extents > 0; extents--) {
      number(indexSize!);
      const offset = number(offsetSize!);
      const length = number(lengthSize!);
      if (!details.has(id)) continue;
      if (method > 1 || (method === 1 && !idat)) throw new BadPhoto();
      const start = (method === 1 ? idat!.body : 0) + base + offset;
      const end = length ? start + length : b.length;
      if (end > b.length || !length) throw new BadPhoto();
      out.fill(details.get(id) === 'mime' ? 0x20 : 0, start, end);
      // An empty but valid block, so strict viewers don't trip over it.
      const empty = orientationTiff(1);
      if (details.get(id) === 'Exif' && length >= 4 + empty.length) out.set(empty, start + 4);
    }
  }
  return out;
}

/**
 * The same photo without its hidden details. Throws, with a message for the
 * person, when a photo can't be read well enough to be sure they are gone.
 */
export function withoutPhotoDetails(bytes: Uint8Array): Uint8Array {
  if (bytes.length > 4 && bytes[0] === 0xff && bytes[1] === 0xd8) return cleanJpeg(bytes);
  if (bytes.length > 8 && u32(bytes, 0) === 0x89504e47) return cleanPng(bytes);
  if (bytes.length > 12 && ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP') return cleanWebp(bytes);
  if (bytes.length > 12 && ascii(bytes, 4, 4) === 'ftyp') return cleanHeif(bytes);
  // These two have no place for camera details.
  if (bytes.length > 6 && (ascii(bytes, 0, 4) === 'GIF8' || ascii(bytes, 0, 2) === 'BM')) return bytes;
  throw new BadPhoto();
}
