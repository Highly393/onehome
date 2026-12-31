import { randomBytes as nodeRandom } from 'node:crypto';

import { newKey, setRandomSource } from '@/lib/e2ee/crypto';
import { resetKeys, setHouseholdKeys, updateKeys } from '@/lib/e2ee/keyring';

const chat = jest.requireActual<typeof import('@/features/chat/api')>('@/features/chat/api');

setRandomSource((n) => new Uint8Array(nodeRandom(n)));

const H = 'house-1';
const C = '3f1c2a9e-1111-4222-8333-944455556666';

describe('chat documents', () => {
  beforeEach(() => {
    resetKeys();
    setHouseholdKeys(H, new Map([[1, newKey()]]));
    updateKeys({ status: 'ready', activeHousehold: H });
  });

  it('accepts common document types, using the extension when the picker is vague', () => {
    expect(chat.documentMimeType('Report.pdf', 'application/pdf')).toBe('application/pdf');
    expect(chat.documentMimeType('Budget.XLSX', 'application/octet-stream')).toBe(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    expect(chat.documentMimeType('notes.txt')).toBe('text/plain');
    expect(chat.documentMimeType('setup.exe', 'application/x-msdownload')).toBeNull();
    expect(chat.documentMimeType('page.html', 'text/html')).toBeNull();
  });

  it('cleans file names', () => {
    expect(chat.safeFileName('../../etc/passwd')).toBe('_.._etc_passwd');
    expect(chat.safeFileName('School: term dates?.pdf')).toBe('School_ term dates_.pdf');
    expect(chat.safeFileName('   ')).toBe('Document');
    const long = chat.safeFileName(`${'a'.repeat(200)}.docx`);
    expect(long.length).toBe(120);
    expect(long.endsWith('.docx')).toBe(true);
  });

  it('formats sizes', () => {
    expect(chat.formatFileSize(512)).toBe('512 B');
    expect(chat.formatFileSize(20_480)).toBe('20 KB');
    expect(chat.formatFileSize(2.5 * 1024 * 1024)).toBe('2.5 MB');
    expect(chat.formatFileSize(null)).toBe('');
  });

  it('stores documents under a neutral name in the conversation folder', () => {
    expect(chat.attachmentPath(C, 'application/pdf', 'abc', 'file')).toBe(`${C}/abc.bin`);
    expect(() => chat.attachmentPath(C, 'text/html', 'abc', 'file')).toThrow();
    expect(chat.attachmentPath(C, 'image/png', 'abc', 'image')).toBe(`${C}/abc.png`);
  });

  it('seals the name and type so the server only sees the size', () => {
    const meta = chat.attachmentMeta(
      { kind: 'file', uri: 'file:///x', mimeType: 'application/pdf', meta: { name: 'Passport scan.pdf', size: 40_000 } },
      1,
    );
    const stored = JSON.stringify(meta);
    expect(stored).not.toContain('Passport');
    expect(stored).not.toContain('application/pdf');
    expect(meta.size).toBe(40_000);
    expect(meta.e2ee).toBe(1);

    expect(chat.documentInfo(meta)).toEqual({ name: 'Passport scan.pdf', mimeType: 'application/pdf', size: 40_000, label: 'PDF' });
  });

  it('shows a generic document when the name can’t be read', () => {
    const meta = chat.attachmentMeta({ kind: 'file', uri: 'file:///x', mimeType: 'text/csv', meta: { name: 'a.csv', size: 10 } }, 1);
    setHouseholdKeys(H, new Map([[1, newKey()]]));
    expect(chat.documentInfo(meta)).toMatchObject({ name: 'Document', label: 'File' });
  });

  it('reads the name of a document that is still sending', () => {
    expect(chat.documentInfo({ name: 'Menu.docx', size: 2048 })).toMatchObject({ name: 'Menu.docx', label: 'Word', size: 2048 });
  });

  it('previews document messages', () => {
    expect(chat.messagePreview({ body: null, attachment_kind: 'file' })).toBe('📎 Document');
    expect(chat.messagePreview({ body: 'Forms', attachment_kind: 'file' })).toBe('📎 Forms');
  });
});
