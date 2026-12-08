import { webAlert } from '@/lib/web-alert';

describe('webAlert (Alert.alert in a browser)', () => {
  const g = globalThis as unknown as { window: { alert: jest.Mock; confirm: jest.Mock } };
  let original: unknown;
  beforeEach(() => {
    original = g.window;
    g.window = { alert: jest.fn(), confirm: jest.fn() };
  });
  afterEach(() => {
    g.window = original as typeof g.window;
  });

  it('runs the action when the person confirms', () => {
    const claim = jest.fn();
    const cancel = jest.fn();
    g.window.confirm.mockReturnValue(true);
    webAlert('Claim “Ice cream”?', 'This uses 25 points.', [{ text: 'Not yet', style: 'cancel', onPress: cancel }, { text: 'Claim', onPress: claim }]);
    expect(g.window.confirm).toHaveBeenCalledWith('Claim “Ice cream”?\n\nThis uses 25 points.');
    expect(claim).toHaveBeenCalled();
    expect(cancel).not.toHaveBeenCalled();
  });

  it('runs cancel when the person declines', () => {
    const del = jest.fn();
    const cancel = jest.fn();
    g.window.confirm.mockReturnValue(false);
    webAlert('Delete?', undefined, [{ text: 'Cancel', style: 'cancel', onPress: cancel }, { text: 'Delete', style: 'destructive', onPress: del }]);
    expect(del).not.toHaveBeenCalled();
    expect(cancel).toHaveBeenCalled();
  });

  it('offers several choices one at a time', () => {
    const camera = jest.fn();
    const library = jest.fn();
    g.window.confirm.mockReturnValueOnce(false).mockReturnValueOnce(true);
    webAlert('Add', undefined, [{ text: 'Take photo', onPress: camera }, { text: 'Photo library', onPress: library }, { text: 'Cancel', style: 'cancel' }]);
    expect(camera).not.toHaveBeenCalled();
    expect(library).toHaveBeenCalled();
  });

  it('shows a plain message with one button', () => {
    const ok = jest.fn();
    webAlert('Saved', 'All done', [{ text: 'OK', onPress: ok }]);
    expect(g.window.alert).toHaveBeenCalledWith('Saved\n\nAll done');
    expect(ok).toHaveBeenCalled();
  });
});
