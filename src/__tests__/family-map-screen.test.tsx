import { act, fireEvent, render, screen } from '@testing-library/react-native';

import FamilyMap from '@/app/(app)/family-map';
import { ToastProvider } from '@/components/ui';
import { useLocationSharing } from '@/features/location/api';
import { ThemeProvider } from '@/theme/theme-provider';

jest.mock('expo-haptics', () => ({ notificationAsync: jest.fn(async () => undefined), selectionAsync: jest.fn(async () => undefined), NotificationFeedbackType: {} }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 59, bottom: 34, left: 0, right: 0 }) }));
jest.mock('expo-router', () => ({ Stack: { Screen: () => null } }));
jest.mock('@/features/auth/auth-provider', () => ({ useUserId: () => 'me' }));
jest.mock('@/features/household/household-provider', () => ({
  useCurrentHousehold: () => ({ id: 'h', name: 'Nn', role: 'owner', timezone: 'Asia/Dubai', members: [], membersById: new Map() }),
}));
jest.mock('@/features/weather/api', () => ({ useWeather: () => ({ data: null }) }));
jest.mock('@/features/location/family-map-view', () => ({ FamilyMapView: () => null }));
jest.mock('@/features/location/api', () => ({
  LocationPermissionDenied: class extends Error {},
  useFamilyLocations: () => ({ data: [], refetch: jest.fn(), isRefetching: false }),
  useLocationSharing: jest.fn(),
}));

const idle = { mutate: jest.fn(), isPending: false, variables: undefined };
const mockSharing = (share: object) => (useLocationSharing as jest.Mock).mockReturnValue({ share: { ...idle, ...share }, stop: idle });
const show = () =>
  render(
    <ThemeProvider>
      <ToastProvider>
        <FamilyMap />
      </ToastProvider>
    </ThemeProvider>,
  );

it('starts sharing when the switch is turned on', async () => {
  const mutate = jest.fn();
  mockSharing({ mutate });
  await show();
  await act(async () => {
    await fireEvent(screen.getByLabelText('Share my location'), 'valueChange', true);
  });
  expect(mutate).toHaveBeenCalledTimes(1);
  expect(mutate.mock.calls[0][0]).toBe(true);
});

it('holds the switch on and says what it is doing while the position is found', async () => {
  mockSharing({ isPending: true, variables: true });
  await show();
  const toggle = screen.getByLabelText('Share my location');
  expect(toggle.props.value).toBe(true);
  expect(screen.getByText('Finding your location…')).toBeTruthy();
});
