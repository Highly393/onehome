/**
 * In-memory keys for this session, plus helpers to seal and open the
 * encrypted columns of each table. Keys are loaded by the KeyKeeper; feature
 * code only calls sealFields / openRows.
 */
import {
  envelopeVersion,
  isSealed,
  openBytes,
  openText,
  sealBytes,
  sealText,
  type KeyPair,
} from './crypto';

export type KeyStatus =
  | 'idle' // signed out
  | 'loading'
  | 'ready'
  | 'needs-restore' // this phone has no key yet but the account does
  | 'error';

export interface HouseholdKeys {
  /** Newest version this phone holds; new content is sealed with it. */
  current: number;
  keys: Map<number, Uint8Array>;
}

interface State {
  status: KeyStatus;
  userId: string | null;
  me: KeyPair | null;
  self: Uint8Array | null;
  activeHousehold: string | null;
  households: Map<string, HouseholdKeys>;
  /** Household ids whose key we're waiting for a family member to share. */
  waiting: Set<string>;
  /** Household ids where this phone can write but can't read some older items yet. */
  olderLocked: Set<string>;
  /** Each household's family safe phrase once read; null = nobody has set one yet. */
  safePhrases: Map<string, string | null>;
  error: string | null;
}

const initial = (): State => ({
  status: 'idle',
  userId: null,
  me: null,
  self: null,
  activeHousehold: null,
  households: new Map(),
  waiting: new Set(),
  olderLocked: new Set(),
  safePhrases: new Map(),
  error: null,
});

let state: State = initial();
const listeners = new Set<() => void>();
const waiters = new Set<() => void>();

export function getKeyState(): Readonly<State> {
  return state;
}

export function subscribeKeys(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function updateKeys(patch: Partial<State>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
  waiters.forEach((w) => w());
}

export function resetKeys() {
  state = initial();
  listeners.forEach((l) => l());
  waiters.forEach((w) => w());
}

export function setHouseholdKeys(householdId: string, keys: Map<number, Uint8Array>) {
  const households = new Map(state.households);
  const waiting = new Set(state.waiting);
  if (keys.size) {
    households.set(householdId, { current: Math.max(...keys.keys()), keys });
    waiting.delete(householdId);
  } else {
    households.delete(householdId);
    waiting.add(householdId);
  }
  updateKeys({ households, waiting });
}

export class KeysNotReady extends Error {
  code = 'E2EE_NOT_READY';
  constructor() {
    super('Your family key isn’t ready yet. Check your connection and try again.');
  }
}

const hasKey = (hid: string | null | undefined) => !!hid && state.households.has(hid);

/**
 * Resolves once the household's key is loaded (or we know we must wait for
 * the family), or after `timeoutMs`. Queries await this so they don't cache
 * locked placeholders during start-up.
 */
export function keysReady(householdId?: string | null, timeoutMs = 8000): Promise<void> {
  const hid = householdId ?? state.activeHousehold;
  const settled = () =>
    state.status === 'needs-restore' ||
    state.status === 'error' ||
    state.status === 'idle' ||
    (state.status === 'ready' && (!hid || hasKey(hid) || state.waiting.has(hid)));
  if (settled()) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      waiters.delete(check);
      clearTimeout(timer);
      resolve();
    };
    const check = () => settled() && done();
    const timer = setTimeout(done, timeoutMs);
    waiters.add(check);
  });
}

export const LOCKED = '🔒 Locked';

// ---------------------------------------------------------------------------
// Which columns are encrypted, per table. Context binds a value to its column.
// ---------------------------------------------------------------------------
export const SEALED_FIELDS = {
  events: ['title', 'description', 'location'],
  tasks: ['title', 'description', 'category'],
  shopping_lists: ['name'],
  shopping_items: ['name', 'quantity', 'category', 'note'],
  reminders: ['title', 'notes'],
  announcements: ['title', 'body'],
  messages: ['body'],
  message_marks: ['value'],
  library_items: ['title', 'body', 'url', 'file_meta'],
  meal_plans: ['recipe_id'],
  memories: ['title', 'note', 'place'],
  // Claims copy the reward's ciphertext, so they open with the rewards.title context.
  rewards: ['title'],
  point_entries: ['note'],
} as const;
export type SealedTable = keyof typeof SEALED_FIELDS;

const ctx = (table: string, field: string) => `${table}.${field}`;

function householdFor(hid?: string | null): { id: string; keys: HouseholdKeys } {
  const id = hid ?? state.activeHousehold;
  const keys = id ? state.households.get(id) : undefined;
  if (!id || !keys) throw new KeysNotReady();
  return { id, keys };
}

/** Encrypt one value for a household (the active one by default). */
export function sealValue(context: string, text: string, householdId?: string | null): string {
  const { keys } = householdFor(householdId);
  return sealText(keys.keys.get(keys.current)!, keys.current, text, context);
}

/** Decrypt one value; plain (older) values pass through, unreadable ones show as locked. */
export function openValue(context: string, value: string, householdId?: string | null): string {
  if (!isSealed(value)) return value;
  const v = envelopeVersion(value);
  try {
    if (v === 's') return state.self ? openText(state.self, value, context) : LOCKED;
    const keys = state.households.get(householdId ?? state.activeHousehold ?? '');
    const key = keys?.keys.get(v as number);
    return key ? openText(key, value, context) : LOCKED;
  } catch {
    return LOCKED;
  }
}

/** Encrypt the sensitive fields present in `values` (others are left alone). */
export function sealFields<T extends Record<string, unknown>>(table: SealedTable, values: T, householdId?: string | null): T {
  const hid = householdId ?? (values.household_id as string | undefined) ?? null;
  const out: Record<string, unknown> = { ...values };
  for (const f of SEALED_FIELDS[table]) {
    const v = out[f];
    // A value shown as locked is left as it is on the server.
    if (v === LOCKED) delete out[f];
    else if (typeof v === 'string' && !isSealed(v)) out[f] = sealValue(ctx(table, f), v, hid);
  }
  return out as T;
}

/** Decrypt a row's sensitive fields. */
export function openRow<T>(table: SealedTable, row: T, householdId?: string | null): T {
  if (!row || typeof row !== 'object') return row;
  const r = row as Record<string, unknown>;
  const hid = householdId ?? (r.household_id as string | undefined) ?? null;
  let out: Record<string, unknown> | null = null;
  for (const f of SEALED_FIELDS[table]) {
    const v = r[f];
    if (isSealed(v)) {
      out ??= { ...r };
      out[f] = openValue(ctx(table, f), v, hid);
    }
  }
  return (out ?? row) as T;
}

export const openRows = <T>(table: SealedTable, rows: T[], householdId?: string | null): T[] =>
  rows.map((r) => openRow(table, r, householdId));

/** True if any sensitive field of the row couldn't be decrypted. */
export function isLockedRow(table: SealedTable, row: Record<string, unknown>): boolean {
  return SEALED_FIELDS[table].some((f) => row[f] === LOCKED);
}

// ---------------------------------------------------------------------------
// Whole JSON values (locations, food rules) and personal values.
// ---------------------------------------------------------------------------
export function sealJson(context: string, value: unknown, householdId?: string | null): string {
  return sealValue(context, JSON.stringify(value), householdId);
}

export function openJson<T>(context: string, envelope: string, householdId?: string | null): T | null {
  const text = openValue(context, envelope, householdId);
  if (text === LOCKED || text === envelope) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

/** Sealed with your personal key: only your own phones can read it. */
export function sealPersonal(context: string, value: unknown): string {
  if (!state.self) throw new KeysNotReady();
  return sealText(state.self, 's', JSON.stringify(value), context);
}

export function openPersonal<T>(context: string, envelope: string): T | null {
  if (!state.self) return null;
  try {
    return JSON.parse(openText(state.self, envelope, context)) as T;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Files (chat photos, voice notes and family memories)
// ---------------------------------------------------------------------------
export function sealFile(bytes: Uint8Array, householdId?: string | null): { bytes: Uint8Array; version: number } {
  const { keys } = householdFor(householdId);
  return { bytes: sealBytes(keys.keys.get(keys.current)!, bytes, 'file'), version: keys.current };
}

export function openFile(bytes: Uint8Array, version: number | null, householdId?: string | null): Uint8Array {
  // Added while there was no family key, so stored as it is.
  if (!version) return bytes;
  const keys = state.households.get(householdId ?? state.activeHousehold ?? '');
  const key = keys?.keys.get(version);
  if (!key) throw new KeysNotReady();
  return openBytes(key, bytes, 'file');
}

/**
 * Decrypts every encrypted value in a data export it can, so "Download my
 * data" is readable. The export doesn't say which table a value came from,
 * so each candidate column (and each family key held) is tried.
 */
export function decryptExport(value: unknown, householdId: string | null = null): unknown {
  if (Array.isArray(value)) return value.map((v) => decryptExport(v, householdId));
  if (!value || typeof value !== 'object') return value;
  const obj = value as Record<string, unknown>;
  const hid = typeof obj.household_id === 'string' ? obj.household_id : householdId;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    out[k] = isSealed(v) ? openAnywhere(k, v, hid) : decryptExport(v, hid);
  }
  return out;
}

function openAnywhere(field: string, envelope: string, hid: string | null): unknown {
  if (envelopeVersion(envelope) === 's') {
    return openPersonal(`food_profiles.${field}`, envelope) ?? LOCKED;
  }
  const contexts = [
    ...Object.entries(SEALED_FIELDS)
      .filter(([, fields]) => (fields as readonly string[]).includes(field))
      .map(([table]) => `${table}.${field}`),
    'member_locations.sealed',
    'food_rule_shares.sealed',
  ];
  const households = hid ? [hid] : [...state.households.keys()];
  for (const h of households) {
    for (const c of contexts) {
      const text = openValue(c, envelope, h);
      if (text !== LOCKED) return text;
    }
  }
  return LOCKED;
}
