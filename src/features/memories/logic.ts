/** Pure helpers for family memories (no React Native imports, so they're easy to test). */
import type { MemoryPhoto, MemoryRow } from '@/lib/models';

export const MAX_PHOTOS = 30;
export const MAX_PHOTO_BYTES = 15 * 1024 * 1024;
export const TITLE_MAX = 120;
export const NOTE_MAX = 2000;
export const PLACE_MAX = 200;

export interface Memory extends MemoryRow {
  photos: MemoryPhoto[];
  /** User ids of everyone who hearted it. */
  hearts: string[];
}

/** Storage path for an encrypted photo: <household>/<memory>/<id>.bin. */
export function memoryPhotoPath(householdId: string, memoryId: string, id: string): string {
  return `${householdId}/${memoryId}/${id}.bin`;
}

/** A random, URL-safe file id. */
export function newFileId(now = Date.now(), rand = Math.random): string {
  return `${now.toString(36)}-${rand().toString(36).slice(2, 10)}`;
}

/** Parses a database date (YYYY-MM-DD) as a local calendar day. */
export function parseDay(day: string): Date {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y!, (m ?? 1) - 1, d ?? 1);
}

/** Local calendar day as YYYY-MM-DD. */
export function toDay(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Memories from this calendar day in earlier years, newest first. */
export function onThisDay<T extends Pick<MemoryRow, 'happened_on'>>(memories: T[], today = new Date()): (T & { yearsAgo: number })[] {
  return memories
    .map((m) => ({ m, d: parseDay(m.happened_on) }))
    .filter(({ d }) => d.getMonth() === today.getMonth() && d.getDate() === today.getDate() && d.getFullYear() < today.getFullYear())
    .map(({ m, d }) => ({ ...m, yearsAgo: today.getFullYear() - d.getFullYear() }))
    .sort((a, b) => a.yearsAgo - b.yearsAgo);
}

/** Groups memories by the month they happened, newest month first. */
export function groupByMonth<T extends Pick<MemoryRow, 'happened_on' | 'created_at'>>(memories: T[]): { key: string; label: string; items: T[] }[] {
  const sorted = [...memories].sort(
    (a, b) => b.happened_on.localeCompare(a.happened_on) || b.created_at.localeCompare(a.created_at),
  );
  const groups: { key: string; label: string; items: T[] }[] = [];
  for (const m of sorted) {
    const key = m.happened_on.slice(0, 7);
    let g = groups[groups.length - 1];
    if (!g || g.key !== key) {
      const d = parseDay(m.happened_on);
      g = { key, label: d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }), items: [] };
      groups.push(g);
    }
    g.items.push(m);
  }
  return groups;
}

/** Photos in the order the poster chose. */
export const sortPhotos = (photos: MemoryPhoto[]) => [...photos].sort((a, b) => a.position - b.position || a.created_at.localeCompare(b.created_at));

export interface MemoryDraft {
  title: string;
  note: string;
  place: string;
  happenedOn: Date;
  photoCount: number;
}

/** Field errors for the add/edit form, or an empty object when it can be saved. */
export function validateMemory(v: MemoryDraft, today = new Date()): Record<string, string> {
  const errs: Record<string, string> = {};
  const title = v.title.trim();
  if (!title) errs.title = 'Give this memory a name, like “Beach day in Fujairah”';
  else if (title.length > TITLE_MAX) errs.title = `Keep the name under ${TITLE_MAX} characters`;
  if (v.place.trim().length > PLACE_MAX) errs.place = `Keep the place under ${PLACE_MAX} characters`;
  if (v.note.trim().length > NOTE_MAX) errs.note = `Keep the story under ${NOTE_MAX} characters`;
  if (toDay(v.happenedOn) > toDay(today)) errs.date = 'Pick a day that has already happened';
  if (v.photoCount < 1) errs.photos = 'Add at least one photo';
  else if (v.photoCount > MAX_PHOTOS) errs.photos = `A memory can hold up to ${MAX_PHOTOS} photos`;
  return errs;
}

/** "3 photos", "1 photo". */
export const photoCount = (n: number) => `${n} photo${n === 1 ? '' : 's'}`;

/** The memory with this person's heart added or taken away. Other memories come back unchanged. */
export function withHeart(memory: Memory, { memoryId, userId, on }: { memoryId: string; userId: string; on: boolean }): Memory {
  if (memory.id !== memoryId) return memory;
  const others = memory.hearts.filter((id) => id !== userId);
  return { ...memory, hearts: on ? [...others, userId] : others };
}

/** What to say when some picked photos couldn't be opened. */
export const unreadableMessage = (n: number) =>
  `${n === 1 ? 'One photo' : `${n} photos`} couldn’t be opened. If ${n === 1 ? 'it’s' : 'they’re'} in iCloud, download ${n === 1 ? 'it' : 'them'} to this device first, then add ${n === 1 ? 'it' : 'them'} again.`;
