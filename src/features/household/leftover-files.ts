import { unwrap } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

const BATCH = 100;

/** Removes the photos and files of households this person has deleted. */
export async function removeLeftoverFiles(): Promise<void> {
  const files = unwrap(await supabase.rpc('my_leftover_files'));
  const byBucket = new Map<string, string[]>();
  for (const f of files) byBucket.set(f.bucket, [...(byBucket.get(f.bucket) ?? []), f.name]);
  for (const [bucket, names] of byBucket) {
    for (let i = 0; i < names.length; i += BATCH) {
      const { error } = await supabase.storage.from(bucket).remove(names.slice(i, i + BATCH));
      if (error) throw error;
    }
  }
}
