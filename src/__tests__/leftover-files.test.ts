import { removeLeftoverFiles } from '@/features/household/leftover-files';

const mockRemove = jest.fn();
const mockRpc = jest.fn();
jest.mock('@/lib/supabase', () => ({
  supabase: {
    rpc: (...a: unknown[]) => mockRpc(...a),
    storage: { from: (bucket: string) => ({ remove: (names: string[]) => mockRemove(bucket, names) }) },
  },
}));

beforeEach(() => jest.clearAllMocks());

test('removes the files of each bucket in batches', async () => {
  const photos = Array.from({ length: 130 }, (_, i) => ({ bucket: 'family-memories', name: `h/${i}` }));
  mockRpc.mockResolvedValue({ data: [{ bucket: 'chat-media', name: 'c/a' }, ...photos], error: null });
  mockRemove.mockResolvedValue({ error: null });
  await removeLeftoverFiles();
  expect(mockRemove.mock.calls.map(([b, n]) => [b, n.length])).toEqual([['chat-media', 1], ['family-memories', 100], ['family-memories', 30]]);
});

test('does nothing when nothing is left', async () => {
  mockRpc.mockResolvedValue({ data: [], error: null });
  await removeLeftoverFiles();
  expect(mockRemove).not.toHaveBeenCalled();
});
