import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import Assistant from '@/app/(app)/assistant';
import { ThemeProvider } from '@/theme/theme-provider';

// Thursday 3 December 2026, 10:00. Only the clock is faked; timers run normally.
jest.useFakeTimers({
  now: new Date(2026, 11, 3, 10, 0),
  doNotFake: ['nextTick', 'setImmediate', 'clearImmediate', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'queueMicrotask', 'requestAnimationFrame', 'cancelAnimationFrame', 'requestIdleCallback', 'cancelIdleCallback', 'hrtime', 'performance'],
});

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('@/lib/haptics', () => ({ haptics: { light: jest.fn(), medium: jest.fn(), success: jest.fn(), selection: jest.fn(), select: jest.fn(), error: jest.fn() } }));
jest.mock('@/features/reminders/local-notifications', () => ({ ensurePermission: jest.fn(async () => true) }));

const mockMembers = [
  { user_id: 'sara', role: 'owner', profile: { id: 'sara', display_name: 'Sara Khan', avatar_color: '#f00' } },
  { user_id: 'omar', role: 'adult', profile: { id: 'omar', display_name: 'Omar', avatar_color: '#0f0' } },
];
let mockRole = 'owner';
jest.mock('@/features/household/household-provider', () => ({
  useCurrentHousehold: () => ({ id: 'h1', role: mockRole, members: mockMembers, membersById: new Map(mockMembers.map((m) => [m.user_id, m])) }),
  useHousehold: () => ({ members: mockMembers }),
}));
jest.mock('@/features/auth/auth-provider', () => ({ useUserId: () => 'sara' }));
jest.mock('@/features/lists/api', () => ({ useLists: () => ({ data: [{ id: 'groc', name: 'Groceries', kind: 'grocery', open: 0, total: 0 }] }) }));

const mockMutation = (result: unknown = 'new-id') => ({
  mutate: jest.fn((_v: unknown, o?: { onSuccess?: (r: unknown) => void }) => o?.onSuccess?.(result)),
  mutateAsync: jest.fn(async () => result),
  isPending: false,
});
const mockEvents = { create: mockMutation('ev1'), update: mockMutation(), remove: mockMutation() };
const mockTasks = { create: mockMutation('t1'), toggle: mockMutation(), remove: mockMutation() };
const mockReminders = { create: mockMutation({ id: 'r1' }), remove: mockMutation() };
const mockLibrary = { create: mockMutation('n1'), remove: mockMutation() };
jest.mock('@/features/calendar/api', () => ({ ...jest.requireActual('@/features/calendar/api'), useEventMutations: () => mockEvents }));
jest.mock('@/features/tasks/api', () => ({ useTaskMutations: () => mockTasks }));
jest.mock('@/features/home/api', () => ({ useReminderMutations: () => mockReminders }));
jest.mock('@/features/library/api', () => ({ useLibraryMutations: () => mockLibrary }));
jest.mock('@/features/meals/api', () => ({ useFoodRules: () => ({ isPending: true }), useMealPlan: () => ({ isPending: true }), useMealMutations: () => ({ saveMany: mockMutation() }) }));

const mockLoadEvents = jest.fn();
const mockAddItems = jest.fn(async () => ({ listId: 'groc', itemIds: ['i1', 'i2'] }));
const mockLoadItems = jest.fn(async () => [] as unknown[]);
const mockSetItemsDone = jest.fn(async () => undefined);
const mockRemoveItems = jest.fn(async () => undefined);
jest.mock('@/features/assistant/data', () => ({
  loadEvents: (...a: unknown[]) => mockLoadEvents(...a),
  loadOpenTasks: jest.fn(async () => []),
  loadReminders: jest.fn(async () => []),
  loadLibrary: jest.fn(async () => [{ id: 'n1', title: 'Wifi password', body: 'The wifi password is sunflower42.', kind: 'note' }]),
  loadItems: (...a: unknown[]) => mockLoadItems(...(a as [])),
  setItemsDone: (...a: unknown[]) => mockSetItemsDone(...(a as [])),
  removeItems: (...a: unknown[]) => mockRemoveItems(...(a as [])),
  loadMeals: jest.fn(async () => []),
  addItemsToList: (...a: unknown[]) => mockAddItems(...(a as [])),
}));
jest.mock('@tanstack/react-query', () => ({ useQueryClient: () => ({ invalidateQueries: jest.fn() }) }));

// On-device speech recognition, faked.
const mockListeners: Record<string, ((e: unknown) => void)[]> = {};
const mockOnDevice = { value: true };
const mockSpeech = {
  isRecognitionAvailable: jest.fn(() => true),
  supportsOnDeviceRecognition: jest.fn((): boolean => mockOnDevice.value),
  requestPermissionsAsync: jest.fn(async () => ({ granted: true })),
  start: jest.fn(),
  stop: jest.fn(),
  abort: jest.fn(),
  addListener: jest.fn((name: string, fn: (e: unknown) => void) => {
    (mockListeners[name] ??= []).push(fn);
    return { remove: () => (mockListeners[name] = (mockListeners[name] ?? []).filter((f) => f !== fn)) };
  }),
};
jest.mock('expo-speech-recognition', () => ({ ExpoSpeechRecognitionModule: mockSpeech }));
const emit = (name: string, e: unknown = {}) => act(() => (mockListeners[name] ?? []).forEach((f) => f(e)));

const dentist = {
  id: 'ev9', title: 'Dentist', starts_at: new Date(2026, 11, 8, 16).toISOString(), ends_at: new Date(2026, 11, 8, 17).toISOString(),
  all_day: false, location: null, recurrence: 'none', recurrence_until: null, memberIds: ['sara'],
  raw: { id: 'ev9', title: 'Dentist', description: null, location: null, category: 'appointment', starts_at: new Date(2026, 11, 8, 16).toISOString(), ends_at: new Date(2026, 11, 8, 17).toISOString(), all_day: false, recurrence: 'none', recurrence_until: null, event_members: [{ user_id: 'sara' }] },
};

const ask = async (text: string) => {
  await fireEvent.changeText(screen.getByTestId('assistant-input'), text);
  await fireEvent.press(screen.getByTestId('assistant-send'));
};

beforeEach(() => {
  jest.clearAllMocks();
  mockRole = 'owner';
  mockOnDevice.value = true;
  mockLoadEvents.mockResolvedValue([dentist]);
  mockLoadItems.mockResolvedValue([]);
  for (const k of Object.keys(mockListeners)) delete mockListeners[k];
});

const show = () => render(<ThemeProvider><Assistant /></ThemeProvider>);

describe('OneHome AI screen', () => {
  it('starts with suggestions and a privacy line', async () => {
    await show();
    expect(screen.getByText('What can I do for you?')).toBeTruthy();
    expect(screen.getByText(/not sent to any AI company/)).toBeTruthy();
  });

  it('shows an event card and saves only after the button is pressed', async () => {
    await show();
    await ask('Meeting with Omar tomorrow 3-4pm');
    expect(screen.getByText('Add to the calendar')).toBeTruthy();
    expect(screen.getByDisplayValue('Meeting with Omar')).toBeTruthy();
    expect(mockEvents.create.mutate).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('assistant-save'));
    expect(mockEvents.create.mutate).toHaveBeenCalledTimes(1);
    const input = (mockEvents.create.mutate.mock.calls[0] as unknown[])[0] as Record<string, unknown>;
    expect(input).toMatchObject({
      title: 'Meeting with Omar',
      starts_at: new Date(2026, 11, 4, 15).toISOString(),
      ends_at: new Date(2026, 11, 4, 16).toISOString(),
      memberIds: ['omar'],
      category: 'work',
    });
    expect(screen.getByText(/Added “Meeting with Omar” to the calendar, tomorrow at 3 pm/)).toBeTruthy();
  });

  it('lets the person edit the title before saving', async () => {
    await show();
    await ask('dentist friday 9am');
    await fireEvent.changeText(screen.getByTestId('assistant-title'), 'Dentist for Zain');
    await fireEvent.press(screen.getByTestId('assistant-save'));
    expect((mockEvents.create.mutate.mock.calls[0] as unknown[])[0]).toMatchObject({ title: 'Dentist for Zain' });
  });

  it('will not save an impossible date', async () => {
    await show();
    await ask('Party on 31 February 2027');
    expect(screen.getByText(/no 31 February/)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('assistant-save'));
    expect(mockEvents.create.mutate).not.toHaveBeenCalled();
  });

  it('shows guesses on the card', async () => {
    await show();
    await ask('call with the bank tomorrow at 3');
    expect(screen.getByText('“3” read as 3 pm.')).toBeTruthy();
  });

  it('saves nothing when dismissed', async () => {
    await show();
    await ask('Dentist next Tuesday at 4pm');
    await fireEvent.press(screen.getByTestId('assistant-dismiss'));
    expect(screen.getByText('Okay, nothing was saved.')).toBeTruthy();
    expect(mockEvents.create.mutate).not.toHaveBeenCalled();
  });

  it('adds a task for someone', async () => {
    await show();
    await ask('Omar needs to take the bins out tomorrow');
    await fireEvent.press(screen.getByTestId('assistant-save'));
    expect((mockTasks.create.mutate.mock.calls[0] as unknown[])[0]).toMatchObject({ title: 'Take the bins out', assignee_id: 'omar', due_at: new Date(2026, 11, 4, 23, 59).toISOString() });
    expect(screen.getByText(/for Omar, due tomorrow/)).toBeTruthy();
  });

  it('adds only my own tasks when my role cannot assign others', async () => {
    mockRole = 'teen';
    await show();
    await ask('Omar needs to take the bins out tomorrow');
    expect(screen.getByText(/only add tasks for yourself/)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('assistant-save'));
    expect((mockTasks.create.mutate.mock.calls[0] as unknown[])[0]).toMatchObject({ assignee_id: 'sara' });
  });

  it('blocks children from adding events', async () => {
    mockRole = 'child';
    await show();
    await ask('Party on Saturday at 3pm');
    expect(screen.getByText(/can’t add events/)).toBeTruthy();
    expect(screen.queryByTestId('assistant-save')).toBeNull();
  });

  it('sets a reminder', async () => {
    await show();
    await ask('Remind me to call Mum at 6pm');
    await fireEvent.press(screen.getByTestId('assistant-save'));
    await waitFor(() => expect(mockReminders.create.mutate).toHaveBeenCalled());
    expect((mockReminders.create.mutate.mock.calls[0] as unknown[])[0]).toMatchObject({ title: 'Call Mum', remind_at: new Date(2026, 11, 3, 18).toISOString(), scope: 'personal' });
  });

  it('asks for a reminder time instead of guessing', async () => {
    await show();
    await ask('Remind me to pay the school fees');
    expect(screen.getByText(/When should I remind you/)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('assistant-save'));
    expect(mockReminders.create.mutate).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByText('Pick a time'));
    await fireEvent.press(screen.getByTestId('assistant-save'));
    await waitFor(() => expect(mockReminders.create.mutate).toHaveBeenCalled());
  });

  it('adds shopping items, and lets one be removed first', async () => {
    await show();
    await ask('Add milk, eggs and bread to the shopping list');
    await fireEvent.press(screen.getByLabelText('Remove Eggs'));
    await fireEvent.press(screen.getByTestId('assistant-save'));
    await waitFor(() => expect(mockAddItems).toHaveBeenCalled());
    expect(mockAddItems).toHaveBeenCalledWith('h1', { listId: 'groc', listName: 'Groceries' }, [
      { name: 'Milk', quantity: null },
      { name: 'Bread', quantity: null },
    ]);
    expect(await screen.findByText(/Added 2 items to Groceries/)).toBeTruthy();
  });

  it('remembers a note', async () => {
    await show();
    await ask('Remember the wifi password is sunflower42');
    await fireEvent.press(screen.getByTestId('assistant-save'));
    expect((mockLibrary.create.mutate.mock.calls[0] as unknown[])[0]).toMatchObject({ kind: 'note', title: 'Wifi password', body: 'The wifi password is sunflower42.', adults_only: false });
  });

  it('answers questions from the calendar', async () => {
    await show();
    await ask('When is the dentist?');
    expect(await screen.findByText('Dentist is on Tue 8 Dec, 4 pm–5 pm.')).toBeTruthy();
  });

  it('answers from remembered notes', async () => {
    await show();
    await ask("What's the wifi password?");
    expect(await screen.findByText('The wifi password is sunflower42.')).toBeTruthy();
  });

  it('moves an event after confirmation, keeping its length', async () => {
    await show();
    await ask('Move the dentist to Friday at 9am');
    await screen.findByText('Move an event');
    await fireEvent.press(screen.getByTestId('assistant-save'));
    const call = mockEvents.update.mutate.mock.calls[0] as unknown[];
    expect(call[0]).toMatchObject({ id: 'ev9', existingMemberIds: ['sara'], input: { starts_at: new Date(2026, 11, 4, 9).toISOString(), ends_at: new Date(2026, 11, 4, 10).toISOString(), title: 'Dentist' } });
  });

  it('says so when there is nothing to move', async () => {
    mockLoadEvents.mockResolvedValue([]);
    await show();
    await ask('Move swimming to Friday');
    expect(await screen.findByText(/couldn't find “Swimming”/)).toBeTruthy();
  });

  it('shows a friendly message when loading fails', async () => {
    mockLoadEvents.mockRejectedValue(new Error('offline'));
    await show();
    await ask("What's on tomorrow?");
    expect(await screen.findByText(/Sorry, I couldn't check that/)).toBeTruthy();
  });
});

describe('voice', () => {
  it('listens on the device only and turns the words into a card', async () => {
    await show();
    await fireEvent.press(screen.getByTestId('assistant-mic'));
    await waitFor(() => expect(mockSpeech.start).toHaveBeenCalled());
    expect(mockSpeech.start.mock.calls[0]![0]).toMatchObject({ requiresOnDeviceRecognition: true, interimResults: true });
    await emit('start');
    await emit('result', { isFinal: false, results: [{ transcript: 'dentist next' }] });
    expect(screen.getByText('“dentist next”')).toBeTruthy();
    await emit('result', { isFinal: true, results: [{ transcript: 'Dentist next Tuesday at 4pm' }] });
    await emit('end');
    expect(screen.getByText('Add to the calendar')).toBeTruthy();
    expect(mockEvents.create.mutate).not.toHaveBeenCalled();
  });

  it('stays off, and says why, when the phone cannot recognise speech on the device', async () => {
    mockOnDevice.value = false;
    await show();
    await fireEvent.press(screen.getByTestId('assistant-mic'));
    expect(await screen.findByText(/voice is off to keep your words private/)).toBeTruthy();
    expect(mockSpeech.start).not.toHaveBeenCalled();
  });

  it('explains when permission is refused', async () => {
    mockSpeech.requestPermissionsAsync.mockResolvedValueOnce({ granted: false });
    await show();
    await fireEvent.press(screen.getByTestId('assistant-mic'));
    expect(await screen.findByText(/needs microphone and speech recognition access/)).toBeTruthy();
    expect(mockSpeech.start).not.toHaveBeenCalled();
  });
  it('undoes a saved event from the Undo button', async () => {
    await show();
    await ask('Dentist tomorrow at 9am');
    await fireEvent.press(screen.getByTestId('assistant-save'));
    await fireEvent.press(screen.getByTestId('assistant-undo'));
    await waitFor(() => expect(screen.getByText(/Undone/)).toBeTruthy());
    expect(mockEvents.remove.mutateAsync).toHaveBeenCalledWith('ev1');
  });

  it('undoes the last thing when the person says "undo"', async () => {
    await show();
    await ask('Add milk and eggs to the shopping list');
    await fireEvent.press(screen.getByTestId('assistant-save'));
    await waitFor(() => expect(mockAddItems).toHaveBeenCalled());
    await ask('undo');
    await waitFor(() => expect(mockRemoveItems).toHaveBeenCalledWith(['i1', 'i2']));
    expect(screen.getByText(/Undone/)).toBeTruthy();
  });

  it('says so when there is nothing to undo', async () => {
    await show();
    await ask('undo');
    expect(screen.getByText('There is nothing to undo here yet.')).toBeTruthy();
  });

  it('switches a card to another kind when the guess was wrong', async () => {
    await show();
    await ask('Dentist tomorrow at 9am');
    expect(screen.getByText('Add to the calendar')).toBeTruthy();
    await fireEvent.press(screen.getByText('Task'));
    expect(screen.getByText('Add a task')).toBeTruthy();
    expect(screen.getByDisplayValue('Dentist')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('assistant-save'));
    expect(mockTasks.create.mutate).toHaveBeenCalledTimes(1);
    expect((mockTasks.create.mutate.mock.calls[0] as unknown[])[0]).toMatchObject({ title: 'Dentist', due_at: new Date(2026, 11, 4, 9).toISOString() });
    expect(mockEvents.create.mutate).not.toHaveBeenCalled();
  });

  it('offers a reminder an hour before a new event', async () => {
    await show();
    await ask('Dentist tomorrow at 9am');
    await fireEvent.press(screen.getByTestId('assistant-save'));
    await fireEvent.press(screen.getByText('Remind me an hour before'));
    expect(screen.getByText('Set a reminder')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('assistant-save'));
    expect((mockReminders.create.mutate.mock.calls[0] as unknown[])[0]).toMatchObject({ title: 'Dentist', remind_at: new Date(2026, 11, 4, 8).toISOString() });
  });

  it('offers choices for a one-word request', async () => {
    await show();
    await ask('eggs');
    expect(screen.getByText(/Did you mean one of these/)).toBeTruthy();
    await fireEvent.press(screen.getByText('Add eggs to the Groceries list'));
    expect(screen.getByText('Add to Groceries')).toBeTruthy();
  });

  it('answers a greeting without a card', async () => {
    await show();
    await ask('hello');
    expect(screen.getByText(/Good morning! What can I do for you\?/)).toBeTruthy();
  });

  it('ticks bought things off the list', async () => {
    mockLoadItems.mockResolvedValue([
      { id: 'm1', name: 'Milk', quantity: '2', is_done: false },
      { id: 'b1', name: 'Bread', quantity: null, is_done: false },
      { id: 'e1', name: 'Eggs', quantity: null, is_done: false },
    ]);
    await show();
    await ask('I bought milk and bread');
    await waitFor(() => expect(screen.getByText('Tick off on Groceries')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('assistant-save'));
    await waitFor(() => expect(mockSetItemsDone).toHaveBeenCalledWith(['m1', 'b1'], true));
    expect(screen.getByText(/Ticked off 2 items on Groceries/)).toBeTruthy();
  });

  it('shifts an event by an amount of time', async () => {
    await show();
    await ask('push the dentist back an hour');
    await waitFor(() => expect(screen.getByText('Move an event')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('assistant-save'));
    const call = (mockEvents.update.mutate.mock.calls[0] as unknown[])[0] as { input: Record<string, unknown> };
    expect(call.input).toMatchObject({ starts_at: new Date(2026, 11, 8, 17).toISOString(), ends_at: new Date(2026, 11, 8, 18).toISOString() });
  });
});

describe('several requests at once', () => {
  it('shows a card for each', async () => {
    await show();
    await ask('dentist friday 4pm and add milk to the shopping list');
    expect(screen.getByText('Add to the calendar')).toBeTruthy();
    expect(screen.getByText('Add to Groceries')).toBeTruthy();
    expect(mockEvents.create.mutate).not.toHaveBeenCalled();
  });
});
