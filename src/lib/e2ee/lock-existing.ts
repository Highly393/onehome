/**
 * Encrypts content written before end-to-end encryption arrived. Each phone
 * locks the rows it's allowed to edit, so a household's history becomes
 * ciphertext as its members open the app.
 */
import { supabase } from '@/lib/supabase';

import { isSealed } from './crypto';
import { getKeyState, SEALED_FIELDS, sealFields, type SealedTable } from './keyring';

const BATCH = 200;
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- only its type is used
const tasksTable = () => supabase.from('tasks');

/** PostgREST filter matching rows where any sensitive field is still readable. */
export function plaintextFilter(table: SealedTable): string {
  return SEALED_FIELDS[table].map((f) => `${f}.not.like.oh1.*`).join(',');
}

type Row = Record<string, unknown> & { id: string };
/** Marks were never stored readable and have no `id`, so there is nothing to lock. */
type LockTable = Exclude<SealedTable, 'message_marks'>;

async function lockRows(table: LockTable, rows: Row[], householdId: string) {
  let locked = 0;
  for (const row of rows) {
    const patch: Record<string, string> = {};
    for (const f of SEALED_FIELDS[table]) {
      const v = row[f];
      if (typeof v === 'string' && !isSealed(v)) patch[f] = v;
    }
    if (!Object.keys(patch).length) continue;
    // `id` for every table except messages is unique; messages are too.
    const { error } = await supabase
      .from(table)
      .update(sealFields(table, patch, householdId) as never)
      .eq('id', row.id);
    if (!error) locked++;
  }
  return locked;
}

export async function lockExistingContent(householdId: string): Promise<number> {
  const { userId, households } = getKeyState();
  if (!userId || !households.has(householdId)) return 0;
  let total = 0;

  const tables: LockTable[] = [
    'tasks',
    'events',
    'shopping_lists',
    'shopping_items',
    'reminders',
    'announcements',
    'library_items',
    'meal_plans',
    'memories',
    'rewards',
    'memories',
    'rewards',
  ];
  for (const table of tables) {
    // Loosely typed: the same query runs against several tables.
    const { data, error } = await (supabase.from(table as 'tasks') as unknown as ReturnType<typeof tasksTable>)
      .select(['id', ...SEALED_FIELDS[table]].join(','))
      .eq('household_id', householdId)
      .or(plaintextFilter(table))
      .limit(BATCH);
    if (error || !data) continue;
    total += await lockRows(table, data as unknown as Row[], householdId);
  }

  // Messages: only the sender can edit, so lock our own.
  const { data: convs } = await supabase.from('conversations').select('id').eq('household_id', householdId);
  const ids = (convs ?? []).map((c) => c.id);
  if (ids.length) {
    const { data } = await supabase
      .from('messages')
      .select('id, body')
      .in('conversation_id', ids)
      .eq('sender_id', userId)
      .not('body', 'is', null)
      .not('body', 'like', 'oh1.*')
      .limit(BATCH);
    total += await lockRows('messages', (data ?? []) as Row[], householdId);
  }
  return total;
}
