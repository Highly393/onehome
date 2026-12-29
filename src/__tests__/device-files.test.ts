import { clearDeviceFiles } from '@/lib/device-files';

const mockDeleted: string[] = [];
const mockCleared: string[] = [];

jest.mock('expo-file-system', () => {
  class Entry {
    name: string;
    constructor(called: string) {
      this.name = called;
    }
    delete() {
      if (this.name === 'm-stuck.jpg') throw new Error('in use');
      mockDeleted.push(this.name);
    }
  }
  class File extends Entry {}
  class Directory extends Entry {}
  const cache = {
    list: () => [
      new Directory('chat-docs'), new Directory('library'), new Directory('expo-updates'),
      new File('m-stuck.jpg'), new File('m-photo.jpg'), new File('mem-photo-v0.jpg'), new File('system.db'),
    ],
  };
  return { File, Directory, Paths: { cache } };
});
jest.mock('expo-image', () => ({ Image: { clearMemoryCache: async () => mockCleared.push('memory'), clearDiskCache: async () => mockCleared.push('disk') } }));
jest.mock('expo-notifications', () => ({ dismissAllNotificationsAsync: async () => mockCleared.push('alerts') }));

it('removes the family’s photos, documents and alerts, and nothing else', async () => {
  await clearDeviceFiles();
  expect(mockDeleted).toEqual(['chat-docs', 'library', 'm-photo.jpg', 'mem-photo-v0.jpg']);
  expect(mockCleared.sort()).toEqual(['alerts', 'disk', 'memory']);
});
