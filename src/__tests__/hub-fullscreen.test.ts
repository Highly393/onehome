import { canFullscreen } from '@/features/hub/hub-data';

describe('canFullscreen', () => {
  it('is true when the browser can fill the screen', () => {
    expect(canFullscreen({ documentElement: { requestFullscreen: () => Promise.resolve() } })).toBe(true);
  });
  it('is false where the browser has no full screen, such as Safari on iPhone', () => {
    expect(canFullscreen({ documentElement: {} })).toBe(false);
  });
  it('is false where there is no page at all', () => {
    expect(canFullscreen(undefined)).toBe(false);
  });
});
