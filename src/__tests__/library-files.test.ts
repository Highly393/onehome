import { filterLibrary, libraryKindMeta, libraryKinds } from '@/features/library/api';
import { fileLabel, fileMetaText, isPhoto, libraryFilePath, libraryFileType, parseFileMeta } from '@/features/library/files';
import type { LibraryItem } from '@/lib/models';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));

describe('library photos and PDFs', () => {
  it('offers Photo and PDF next to the other kinds', () => {
    expect(libraryKinds).toEqual(['note', 'link', 'contact', 'document', 'photo', 'pdf']);
    expect(libraryKindMeta.photo.label).toBe('Photo');
    expect(libraryKindMeta.pdf.label).toBe('PDF');
  });

  it('accepts JPEG, PNG and PDF only, using the extension when the picker is vague', () => {
    expect(libraryFileType('IMG_9417.JPG', null)).toBe('image/jpeg');
    expect(libraryFileType('scan', 'image/jpg')).toBe('image/jpeg');
    expect(libraryFileType('card.png', 'application/octet-stream')).toBe('image/png');
    expect(libraryFileType('Term dates.pdf', '')).toBe('application/pdf');
    expect(libraryFileType('notes.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')).toBeNull();
    expect(libraryFileType('photo.heic', 'image/heic')).toBeNull();
    expect(isPhoto('image/png')).toBe(true);
    expect(isPhoto('application/pdf')).toBe(false);
  });

  it('stores files inside the household and item folder, with a neutral name', () => {
    expect(libraryFilePath('h-1', 'item-2', 'abc-123')).toBe('h-1/item-2/abc-123.bin');
    expect(libraryFilePath('h', 'i')).toMatch(/^h\/i\/[a-z0-9-]+\.bin$/);
  });

  it('keeps the name, type and size together for sealing, and reads them back safely', () => {
    const text = fileMetaText({ name: '../secret/Term dates.pdf', mimeType: 'application/pdf', size: 1_258_291 });
    const meta = parseFileMeta(text)!;
    expect(meta.name).not.toContain('/');
    expect(meta.mimeType).toBe('application/pdf');
    expect(fileLabel(meta)).toBe('PDF · 1.2 MB');
    expect(parseFileMeta(null)).toBeNull();
    expect(parseFileMeta('🔒 Locked')).toBeNull();
    expect(parseFileMeta(JSON.stringify({ name: 'x.exe', mimeType: 'application/x-msdownload' }))).toBeNull();
    expect(fileLabel({ name: 'a.jpg', mimeType: 'image/jpeg', size: null })).toBe('JPEG photo');
  });

  it('finds items by their file name', () => {
    const base = { household_id: 'h', url: null, adults_only: false, created_by: null, created_at: '', updated_at: '', body: null, file_path: null, file_key_version: null, file_meta: null };
    const items: LibraryItem[] = [
      { ...base, id: '1', kind: 'pdf', title: 'School', file_path: 'h/1/a.bin', file_key_version: 1, file_meta: fileMetaText({ name: 'Term-dates-2027.pdf', mimeType: 'application/pdf', size: 10 }) },
      { ...base, id: '2', kind: 'photo', title: 'Vaccination card', file_path: 'h/2/b.bin', file_key_version: 1, file_meta: fileMetaText({ name: 'IMG_1.jpg', mimeType: 'image/jpeg', size: 10 }) },
    ];
    expect(filterLibrary(items, 'term-dates', 'all').map((i) => i.id)).toEqual(['1']);
    expect(filterLibrary(items, '', 'photo').map((i) => i.id)).toEqual(['2']);
  });
});
