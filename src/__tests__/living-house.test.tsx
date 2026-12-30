import { render, screen } from '@testing-library/react-native';

import { EmptyState } from '@/components/ui';
import { stepsFor } from '@/components/ui/scene';
import { SCENE_RATIO, stageFor } from '@/features/home/house-map';
import { ThemeProvider } from '@/theme/theme-provider';

describe('where the moving parts sit on the Home picture', () => {
  it('fills a tall frame and crops the sides evenly', () => {
    const s = stageFor(300, 800);
    expect(s.h).toBe(800);
    expect(s.w).toBe(500);
    expect(s.left).toBe(-100);
    expect(s.top).toBe(0);
  });

  it('fills a wide frame and crops the sky, never the ground', () => {
    const s = stageFor(1000, 900);
    expect(s.w).toBe(1000);
    expect(s.left).toBe(0);
    expect(s.top + s.h).toBe(900);
    expect(s.h / s.w).toBeCloseTo(SCENE_RATIO);
  });
});

describe('scenes that fill up', () => {
  it('starts empty, rewards the first thing done, and is only full at the end', () => {
    expect(stepsFor(0)).toBe(0);
    expect(stepsFor(0.05)).toBe(1);
    expect(stepsFor(0.5)).toBe(2);
    expect(stepsFor(0.99)).toBe(2);
    expect(stepsFor(1)).toBe(3);
  });

  it('shows a scene on an empty screen without reading it out', async () => {
    await render(
      <ThemeProvider>
        <EmptyState icon="gift-outline" scene="gift" title="No rewards yet" />
      </ThemeProvider>,
    );
    expect(screen.getByText('No rewards yet')).toBeTruthy();
    expect(screen.queryByTestId('scene-gift')).toBeNull();
    expect(screen.getByTestId('scene-gift', { includeHiddenElements: true })).toBeTruthy();
  });
});
