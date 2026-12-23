// The "person" in restore-drill.sh: makes an account with a family and a
// photo, then after the restore signs back in and checks it's all there.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';

import { createClient } from '@supabase/supabase-js';

const [mode, stateFile] = process.argv.slice(2);
const { API_URL, PUBLISHABLE_KEY } = process.env;
const client = createClient(API_URL, PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const ok = ({ data, error }) => {
  if (error) throw error;
  return data;
};
const photo = Buffer.from('not really a photo, but these bytes must come back unchanged');

if (mode === 'seed') {
  const email = `drill-${Date.now()}@test.dev`;
  const password = `Drill-${crypto.randomUUID()}`;
  ok(await client.auth.signUp({ email, password, options: { data: { display_name: 'Drill' } } }));
  const household = ok(await client.rpc('create_household', { p_name: 'Drill family' }));
  const conversation = ok(await client.rpc('household_conversation', { p_household: household }));
  const path = `${conversation}/drill.png`;
  ok(await client.storage.from('chat-media').upload(path, photo, { contentType: 'image/png' }));
  await writeFile(stateFile, JSON.stringify({ email, password, household, path }));
} else {
  const { email, password, household, path } = JSON.parse(await readFile(stateFile, 'utf8'));
  ok(await client.auth.signInWithPassword({ email, password }));
  assert.equal(ok(await client.from('households').select('name').eq('id', household).single()).name, 'Drill family');
  const file = ok(await client.storage.from('chat-media').download(path));
  assert.deepEqual(Buffer.from(await file.arrayBuffer()), photo);
  assert.equal(file.type, 'image/png');
  // Only the sender may delete a photo, so this fails if the sender was lost.
  assert.equal(ok(await client.storage.from('chat-media').remove([path])).length, 1);
  console.log('Signed in with the old password; the family and photo are back.');
}
