import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { Segmented } from '@/components/ui';
import { bentPill, pullAt, tabAt, tabCenter } from '@/features/navigation/bend';
import { GlassTabBar, type GlassTab } from '@/features/navigation/glass-tab-bar';
import { MenuButton } from '@/features/navigation/menu-button';
import { SideMenuProvider } from '@/features/navigation/side-menu';
import { ThemeProvider } from '@/theme/theme-provider';

let mockRole = 'owner';
jest.mock('expo-haptics', () => ({ selectionAsync: jest.fn(async () => undefined) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 59, bottom: 34, left: 0, right: 0 }) }));
jest.mock('expo-router', () => ({ router: { push: jest.fn(), navigate: jest.fn() }, usePathname: () => '/' }));
jest.mock('@/features/auth/auth-provider', () => ({ useAuth: () => ({ profile: { display_name: 'Sara Rahman', avatar_color: '#10B981' } }) }));
jest.mock('@/features/household/household-provider', () => ({
  useCurrentHousehold: () => ({ id: 'h', name: 'The Rahmans', role: mockRole, members: [{}, {}] }),
}));
jest.mock('@/features/home/api', () => ({ useDashboardCounts: () => ({ data: { open_items: 6, unread_announcements: 2 } }) }));
jest.mock('@/features/calendar/api', () => ({ useEvents: () => ({ data: undefined }) }));

const wrap = async (ui: ReactNode) => 
  render(
    <GestureHandlerRootView>
      <ThemeProvider>{ui}</ThemeProvider>
    </GestureHandlerRootView>,
  );
const layout = (width: number) => ({ nativeEvent: { layout: { width, height: 64, x: 0, y: 0 } } });

/** Highest and lowest y of the outline near a given x. */
function edgesAt(path: string, x: number) {
  const ys = path
    .slice(1, -1)
    .split('L')
    .map((p) => p.split(' ').map(Number) as [number, number])
    .filter(([px]) => Math.abs(px - x) < 5)
    .map(([, y]) => y);
  return [Math.min(...ys), Math.max(...ys)] as const;
}

describe('the bending outline', () => {
  it('is a plain pill at rest', () => {
    const path = bentPill(360, 64, 180, 0, 0);
    expect(edgesAt(path, 100)).toEqual([0, 64]);
    expect(edgesAt(path, 180)).toEqual([0, 64]);
  });

  it('sags most under the thumb, more at the bottom, and not at all far away', () => {
    const [top, bottom] = edgesAt(bentPill(360, 64, 180, 15, 0), 180);
    expect(top).toBeGreaterThan(8);
    expect(bottom - 64).toBeGreaterThan(top);
    expect(edgesAt(bentPill(360, 64, 180, 15, 0), 40)[1]).toBeCloseTo(64, 1);
    expect(pullAt(0)).toBe(1);
  });

  it('finds the tab under the thumb and holds at the ends', () => {
    for (let i = 0; i < 5; i++) expect(tabAt(tabCenter(i, 5, 360, 7), 5, 360, 7)).toBe(i);
    expect(tabAt(-50, 5, 360, 7)).toBe(0);
    expect(tabAt(900, 5, 360, 7)).toBe(4);
  });
});

describe('GlassTabBar', () => {
  const tabs: GlassTab[] = [
    { name: '(home)', title: 'Home', icon: 'home-outline', iconActive: 'home' },
    { name: 'chat', title: 'Chats', icon: 'chatbubbles-outline', iconActive: 'chatbubbles', badge: 120 },
  ];

  it('marks the open tab, reads out unread counts and opens the one tapped', async () => {
    const onSelect = jest.fn();
    await wrap(<GlassTabBar tabs={tabs} index={0} onSelect={onSelect} />);
    await fireEvent(screen.getByTestId('tab-bar'), 'layout', layout(360));
    expect(screen.getByRole('tab', { name: 'Home' }).props.accessibilityState).toMatchObject({ selected: true });
    expect(screen.getByText('99+')).toBeTruthy();
    await fireEvent.press(screen.getByRole('tab', { name: 'Chats, 99+ unread' }));
    expect(onSelect).toHaveBeenCalledWith(1);
  });
});

describe('Segmented', () => {
  function Switcher({ onChange }: { onChange: (v: string) => void }) {
    const [value, setValue] = useState('month');
    return (
      <Segmented
        value={value}
        onChange={(v) => {
          setValue(v);
          onChange(v);
        }}
        options={['month', 'week', 'agenda'].map((v) => ({ value: v, label: v }))}
      />
    );
  }

  it('moves the selection to the option tapped', async () => {
    const onChange = jest.fn();
    await wrap(<Switcher onChange={onChange} />);
    await fireEvent(screen.getByTestId('segmented'), 'layout', layout(306));
    await fireEvent.press(screen.getByRole('tab', { name: 'agenda' }));
    expect(onChange).toHaveBeenCalledWith('agenda');
    expect(screen.getByRole('tab', { name: 'agenda' }).props.accessibilityState).toMatchObject({ selected: true });
  });
});

describe('the side menu', () => {
  beforeEach(() => {
    mockRole = 'owner';
    (router.push as jest.Mock).mockClear();
  });
  const open = async () => {
    await wrap(
      <SideMenuProvider>
        <MenuButton />
      </SideMenuProvider>,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Menu, 2 unread announcements' }));
  };

  it('opens from the button, goes to a page and closes', async () => {
    await open();
    expect(screen.getByText('Sara')).toBeTruthy();
    await act(async () => {
      await fireEvent.press(screen.getByRole('button', { name: 'Shopping lists, 6' }));
    });
    expect(router.push).toHaveBeenCalledWith('/lists');
    expect(screen.queryByTestId('side-menu')).toBeNull();
  });

  it('closes without going anywhere when you tap outside', async () => {
    await open();
    await act(async () => {
      await fireEvent.press(screen.getByTestId('side-menu-scrim'));
    });
    expect(screen.queryByTestId('side-menu')).toBeNull();
    expect(router.push).not.toHaveBeenCalled();
  });

  it('leaves Memories out for helpers', async () => {
    mockRole = 'helper';
    await open();
    expect(screen.queryByText('Memories')).toBeNull();
    expect(screen.getByText('Rewards')).toBeTruthy();
  });

  it('holds everything the More tab used to', async () => {
    await open();
    for (const label of ['Family Hub', 'Family library', 'Today in brief', 'Weather', 'News', 'Reminders', 'Notifications', 'Settings']) {
      expect(screen.getByText(label)).toBeTruthy();
    }
  });
});
