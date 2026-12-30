import { withoutPhotoDetails } from '@/lib/photo-metadata';

/**
 * 8 by 4 pixel photos, turned on their side, each carrying a made-up GPS
 * position, a phone name ("SecretPhone") and, where the format has one, a note.
 */
const photos = {
  jpeg:
    '/9j/4AAQSkZJRgABAQAAAQABAAD/4QCsRXhpZgAATU0AKgAAAAgAAwEPAAIAAAAMAAAAMgESAAMAAAABAAYAAIglAAQAAAABAAAAPgAAAABTZWNyZXRQaG9uZQAABAABAAIAAAACTgAAAAACAAUAAAADAAAAdAADAAIAAAACRQAAAAAEAAUAAAADAAAAjAAAAAAAAAAZAAAAAQAAAAwAAAABAAAAAwAAAAEAAAA3AAAAAQAAABAAAAABAAAAAgAAAAH//gAMU2VjcmV0Tm90Zf/bAEMAGxIUFxQRGxcWFx4cGyAoQisoJSUoUTo9MEJgVWVkX1VdW2p4mYFqcZBzW12FtYaQnqOrratngLzJuqbHmairpP/bAEMBHB4eKCMoTisrTqRuXW6kpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpKSkpP/AABEIAAQACAMBIgACEQEDEQH/xAAfAAABBQEBAQEBAQAAAAAAAAAAAQIDBAUGBwgJCgv/xAC1EAACAQMDAgQDBQUEBAAAAX0BAgMABBEFEiExQQYTUWEHInEUMoGRoQgjQrHBFVLR8CQzYnKCCQoWFxgZGiUmJygpKjQ1Njc4OTpDREVGR0hJSlNUVVZXWFlaY2RlZmdoaWpzdHV2d3h5eoOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4eLj5OXm5+jp6vHy8/T19vf4+fr/xAAfAQADAQEBAQEBAQEBAAAAAAAAAQIDBAUGBwgJCgv/xAC1EQACAQIEBAMEBwUEBAABAncAAQIDEQQFITEGEkFRB2FxEyIygQgUQpGhscEJIzNS8BVictEKFiQ04SXxFxgZGiYnKCkqNTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqCg4SFhoeIiYqSk5SVlpeYmZqio6Slpqeoqaqys7S1tre4ubrCw8TFxsfIycrS09TV1tfY2dri4+Tl5ufo6ery8/T19vf4+fr/2gAMAwEAAhEDEQA/AKNFFFc57B//2Q==',
  png:
    'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAECAIAAAA8r+mnAAAApGVYSWZNTQAqAAAACAADAQ8AAgAAAAwAAAAyARIAAwAAAAEABgAAiCUABAAAAAEAAAA+AAAAAFNlY3JldFBob25lAAAEAAEAAgAAAAJOAAAAAAIABQAAAAMAAAB0AAMAAgAAAAJFAAAAAAQABQAAAAMAAACMAAAAAAAAABkAAAABAAAADAAAAAEAAAADAAAAAQAAADcAAAABAAAAEAAAAAEAAAACAAAAAePQ+60AAAAUSURBVHicYzwhJ8eADTBhFSVLAgBmJgEMciYILgAAAABJRU5ErkJggg==',
  webp:
    'UklGRgIBAABXRUJQVlA4WAoAAAAMAAAABwAAAwAAVlA4ICYAAABwAQCdASoIAAQAB0CWJaACdAFAAAD+5AFjCaSdH8zfhR8nUAAAAEVYSUakAAAATU0AKgAAAAgAAwEPAAIAAAAMAAAAMgESAAMAAAABAAYAAIglAAQAAAABAAAAPgAAAABTZWNyZXRQaG9uZQAABAABAAIAAAACTgAAAAACAAUAAAADAAAAdAADAAIAAAACRQAAAAAEAAUAAAADAAAAjAAAAAAAAAAZAAAAAQAAAAwAAAABAAAAAwAAAAEAAAA3AAAAAQAAABAAAAABAAAAAgAAAAFYTVAgCQAAAFNlY3JldFhtcAA=',
  heif:
    'AAAAHGZ0eXBoZWljAAAAAG1pZjFoZWljbWlhZgAAAgdtZXRhAAAAAAAAACFoZGxyAAAAAAAAAABwaWN0AAAAAAAAAAAAAAAAAAAAAEZpbG9jAAAAAERAAAMAAQAAAAACKwABAAAAAAAAACYAAgAAAAACUQABAAAAAAAAAK4AAwAAAAAC/wABAAAAAAAAAAkAAABiaWluZgAAAAAAAwAAABVpbmZlAgAAAAABAABodmMxAAAAABVpbmZlAgAAAQACAABFeGlmAAAAACppbmZlAgAAAQADAABtaW1lAGFwcGxpY2F0aW9uL3JkZit4bWwAAAAAAA5waXRtAAAAAAABAAAA/GlwcnAAAADcaXBjbwAAAHVodmNDAQNwAAAAkAAAAAAAHvAA/P34+AAADwNgAAEAGEABDAH//wNwAAADAJAAAAMAAAMAHroCQGEAAQApQgEBA3AAAAMAkAAAAwAAAwAeoCCBBZbqrprm4CGgwIAAAAyAAAADAIRiAAEABkQBwXPBiQAAABNjb2xybmNseAABAA0ABoAAAAAUaXNwZQAAAAAAAABAAAAAQAAAAChjbGFwAAAACAAAAAEAAAAEAAAAAf///8gAAAAC////xAAAAAIAAAAQcGl4aQAAAAADCAgIAAAAGGlwbWEAAAAAAAAAAQABBYECAwWEAAAAKGlyZWYAAAAAAAAADmNkc2MAAgABAAEAAAAOY2RzYwADAAEAAQAAAOVtZGF0AAAAIigBrwQSE0zg+OnCaD/ZN/mqVgiPJ+2rK+NJn3exGJKp/6AAAAAGRXhpZgAATU0AKgAAAAgAAwEPAAIAAAAMAAAAMgESAAMAAAABAAYAAIglAAQAAAABAAAAPgAAAABTZWNyZXRQaG9uZQAABAABAAIAAAACTgAAAAACAAUAAAADAAAAdAADAAIAAAACRQAAAAAEAAUAAAADAAAAjAAAAAAAAAAZAAAAAQAAAAwAAAABAAAAAwAAAAEAAAA3AAAAAQAAABAAAAABAAAAAgAAAAFTZWNyZXRYbXA=',
};

const bytes = (b64: string) => new Uint8Array(Buffer.from(b64, 'base64'));
const text = (b: Uint8Array) => Buffer.from(b).toString('latin1');
/** Tag 0x8825 points at the GPS block, in either byte order. */
const GPS = /\x88\x25\x00\x04|\x25\x88\x04\x00/;
/** Tag 0x0112 (rotation), one short, value 6. */
const TURNED = /\x01\x12\x00\x03\x00\x00\x00\x01\x00\x06/;

describe('hidden photo details', () => {
  it.each(Object.entries(photos))('are gone from a %s photo', (_type, b64) => {
    const before = bytes(b64);
    expect(text(before)).toMatch(GPS);
    expect(text(before)).toContain('Secret');
    const after = text(withoutPhotoDetails(before));
    expect(after).not.toMatch(GPS);
    expect(after).not.toContain('Secret');
  });

  it.each(['jpeg', 'png', 'webp'] as const)('keeps a %s photo the right way up', (type) => {
    expect(text(withoutPhotoDetails(bytes(photos[type])))).toMatch(TURNED);
  });

  it('keeps every byte of a HEIC photo in its place', () => {
    const before = bytes(photos.heif);
    expect(withoutPhotoDetails(before)).toHaveLength(before.length);
    expect(text(before)).toContain('Secret'); // the picked photo itself isn't changed
  });

  it('drops what phones add after the picture, such as a short video', () => {
    const motion = new Uint8Array([...bytes(photos.jpeg), ...Buffer.from('ftypmp42 SecretVideo')]);
    const after = withoutPhotoDetails(motion);
    expect(text(after)).not.toContain('SecretVideo');
    expect([...after.slice(-2)]).toEqual([0xff, 0xd9]);
  });

  it('gives the same result when run twice', () => {
    for (const b64 of Object.values(photos)) {
      const once = withoutPhotoDetails(bytes(b64));
      expect(withoutPhotoDetails(once)).toEqual(once);
    }
  });

  it('refuses a photo it can’t check, instead of sending it as it is', () => {
    const jpeg = bytes(photos.jpeg);
    expect(() => withoutPhotoDetails(jpeg.slice(0, 40))).toThrow('couldn’t be prepared');
    expect(() => withoutPhotoDetails(Uint8Array.from(Buffer.from('II*\0 a camera raw file')))).toThrow('couldn’t be prepared');
    expect(() => withoutPhotoDetails(new Uint8Array())).toThrow('couldn’t be prepared');
  });
});
