// Copies every uploaded file out of, or back into, Supabase Storage.
// Used by backup-db.sh and restore-db.sh; not meant to be run by hand.
//   STORAGE_URL=... SUPABASE_SECRET_KEY=... node scripts/storage-files.mjs download|upload <folder>
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve, sep } from 'node:path';

import { createClient } from '@supabase/supabase-js';

const [mode, folder] = process.argv.slice(2);
const { STORAGE_URL, SUPABASE_SECRET_KEY } = process.env;
if (!['download', 'upload'].includes(mode) || !folder || !STORAGE_URL || !SUPABASE_SECRET_KEY) {
  console.error('Usage: STORAGE_URL=... SUPABASE_SECRET_KEY=... node scripts/storage-files.mjs download|upload <folder>');
  process.exit(1);
}
const root = resolve(folder);
const { storage } = createClient(STORAGE_URL, SUPABASE_SECRET_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

const ok = ({ data, error }, what) => {
  if (error) throw new Error(`${what}: ${error.message}`);
  return data;
};

/** Every file in a bucket. Folders come back from list() without an id. */
async function* filesIn(bucket, prefix = '') {
  const PAGE = 100;
  for (let offset = 0; ; offset += PAGE) {
    const page = ok(await storage.from(bucket).list(prefix, { limit: PAGE, offset, sortBy: { column: 'name', order: 'asc' } }), `Listing ${bucket}/${prefix}`);
    for (const item of page) {
      const path = prefix ? `${prefix}/${item.name}` : item.name;
      if (item.id) yield { path, type: item.metadata?.mimetype ?? 'application/octet-stream' };
      else yield* filesIn(bucket, path);
    }
    if (page.length < PAGE) return;
  }
}

let count = 0;
if (mode === 'download') {
  await mkdir(root, { recursive: true });
  const types = {};
  for (const bucket of ok(await storage.listBuckets(), 'Listing file areas')) {
    for await (const { path, type } of filesIn(bucket.id)) {
      const to = resolve(root, bucket.id, path);
      if (!to.startsWith(root + sep)) throw new Error(`Refusing to write outside the backup: ${bucket.id}/${path}`);
      const blob = ok(await storage.from(bucket.id).download(path), `Downloading ${bucket.id}/${path}`);
      await mkdir(dirname(to), { recursive: true });
      await writeFile(to, Buffer.from(await blob.arrayBuffer()));
      types[`${bucket.id}/${path}`] = type;
      count += 1;
    }
  }
  await writeFile(join(root, 'types.json'), JSON.stringify(types, null, 1));
} else {
  const types = JSON.parse(await readFile(join(root, 'types.json'), 'utf8'));
  for (const entry of await readdir(root, { recursive: true, withFileTypes: true })) {
    const full = join(entry.parentPath, entry.name);
    const key = relative(root, full).split(sep).join('/');
    if (!entry.isFile() || key === 'types.json') continue;
    const [bucket, ...rest] = key.split('/');
    ok(await storage.from(bucket).upload(rest.join('/'), await readFile(full), { contentType: types[key], upsert: true }), `Uploading ${key}`);
    count += 1;
  }
  const expected = Object.keys(types).length;
  if (count !== expected) throw new Error(`The backup lists ${expected} files but ${count} were there.`);
}
console.log(`    ${count} files ${mode === 'download' ? 'saved' : 'put back'}`);
