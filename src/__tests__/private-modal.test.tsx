import { render } from '@testing-library/react-native';
import { AppState, Platform, Text } from 'react-native';

import { PrivateModal } from '@/components/ui/private-modal';

describe('pop-overs with family content', () => {
  let change: (state: string) => void;
  beforeEach(() => {
    change = () => undefined;
    jest.spyOn(AppState, 'addEventListener').mockImplementation(((_: string, fn: (s: string) => void) => {
      change = fn;
      return { remove: () => (change = () => undefined) };
    }) as never);
  });
  afterEach(() => jest.restoreAllMocks());

  it('close when the app is left, and stay when it comes back', async () => {
    const onClose = jest.fn();
    await render(<PrivateModal visible onRequestClose={onClose}><Text>Photo</Text></PrivateModal>);
    change('active');
    expect(onClose).not.toHaveBeenCalled();
    change('inactive');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('stay open in a browser when the tab changes', async () => {
    jest.replaceProperty(Platform, 'OS', 'web');
    const onClose = jest.fn();
    await render(<PrivateModal visible onRequestClose={onClose}><Text>Photo</Text></PrivateModal>);
    change('background');
    expect(onClose).not.toHaveBeenCalled();
  });
});
