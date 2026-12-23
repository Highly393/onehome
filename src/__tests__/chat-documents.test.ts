const chat = jest.requireActual<typeof import('@/features/chat/api')>('@/features/chat/api');

const C = '3f1c2a9e-1111-4222-8333-944455556666';

describe('chat documents', () => {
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

  it('keeps the name, type and size with the message', () => {
    const meta = chat.attachmentMeta({ kind: 'file', uri: 'file:///x', mimeType: 'application/pdf', meta: { name: 'Term dates.pdf', size: 40_000 } });
    expect(chat.documentInfo(meta)).toEqual({ name: 'Term dates.pdf', mimeType: 'application/pdf', size: 40_000, label: 'PDF' });
    expect(chat.attachmentKeyVersion(meta)).toBeNull();
    expect(chat.attachmentKeyVersion({ e2ee: 2 })).toBe(2);
  });

  it('shows a generic document when an older name can’t be opened', async () => {
    const [m] = await chat.openMessages([{ body: null, attachment_meta: { e2ee: 1, size: 10, doc: 'oh1.1.QUJD' } } as never]);
    expect(m!.attachment_meta).toEqual({ e2ee: 1, size: 10 });
    expect(chat.documentInfo(m!.attachment_meta)).toMatchObject({ name: 'Document', label: 'File', size: 10 });
  });

  it('reads the name of a document that is still sending', () => {
    expect(chat.documentInfo({ name: 'Menu.docx', size: 2048 })).toMatchObject({ name: 'Menu.docx', label: 'Word', size: 2048 });
  });

  it('previews document messages', () => {
    expect(chat.messagePreview({ body: null, attachment_kind: 'file' })).toBe('📎 Document');
    expect(chat.messagePreview({ body: 'Forms', attachment_kind: 'file' })).toBe('📎 Forms');
  });
});
