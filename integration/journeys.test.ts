/**
 * End-to-end journeys through the real Supabase API (auth, RPCs, RLS,
 * triggers) using the same client library the app uses. Requires the local
 * stack: `npx supabase start`. Each run uses fresh random accounts.
 */
import { randomBytes } from 'node:crypto';

import { beforeAll, describe, expect, it } from '@jest/globals';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import type { Database } from '@/lib/database.types';
import { newKey, open, seal, setRandomSource } from '@/lib/e2ee/crypto';

const URL = process.env.SUPABASE_TEST_URL ?? 'http://127.0.0.1:54321';
const KEY = process.env.SUPABASE_TEST_ANON_KEY ?? 'sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH';
type Client = SupabaseClient<Database>;

const run = Date.now().toString(36);

// The database only accepts content that was encrypted on the phone, so these
// journeys write the way the app does: sealed with a family key, as version 1.
setRandomSource((n) => Uint8Array.from(randomBytes(n)));
const familyKey = newKey();
const locked = (text: string) => `oh1.1.${seal(familyKey, text)}`;
const unlocked = (stored: string | null | undefined) => (stored ? open<string>(familyKey, stored.replace(/^oh1\.1\./, '')) : stored);

async function account(name: string): Promise<{ client: Client; id: string }> {
  const client = createClient<Database>(URL, KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await client.auth.signUp({
    email: `${name}.${run}@onehome.test`,
    password: 'Passw0rd!test',
    options: { data: { display_name: name } },
  });
  if (error || !data.user || !data.session) throw error ?? new Error('sign-up returned no session');
  return { client, id: data.user.id };
}

let parent: { client: Client; id: string };
let kid: { client: Client; id: string };
let stranger: { client: Client; id: string };
let householdId: string;

beforeAll(async () => {
  [parent, kid, stranger] = await Promise.all([account('Parent'), account('Kid'), account('Stranger')]);
});

describe('household onboarding', () => {
  it('registers with a profile created from sign-up metadata', async () => {
    const { data } = await parent.client.from('profiles').select('display_name').eq('id', parent.id).single();
    expect(data?.display_name).toBe('Parent');
  });

  it('creates a household and invites a child who joins from another account', async () => {
    const created = await parent.client.rpc('create_household', { p_name: `Family ${run}`, p_kind: 'family', p_timezone: 'Asia/Dubai' });
    expect(created.error).toBeNull();
    householdId = created.data!;

    const invite = await parent.client.rpc('create_invitation', { p_household: householdId, p_role: 'child' });
    expect(invite.error).toBeNull();
    const code = invite.data![0]!.code;

    const preview = await kid.client.rpc('preview_invitation', { p_code: code });
    expect(preview.data?.[0]?.household_name).toBe(`Family ${run}`);

    const joined = await kid.client.rpc('accept_invitation', { p_code: code });
    expect(joined.data).toBe(householdId);

    const roster = await kid.client.from('household_members').select('user_id, role').eq('household_id', householdId);
    expect(roster.data).toHaveLength(2);
  });

  it('lets the profile be completed', async () => {
    const res = await kid.client.from('profiles').update({ display_name: 'Kiddo', onboarded_at: new Date().toISOString() }).eq('id', kid.id).select().single();
    expect(res.data?.display_name).toBe('Kiddo');
  });
});

describe('calendar journey', () => {
  let eventId: string;
  it('creates an event that the other member sees, then edits and deletes it', async () => {
    const start = new Date(Date.now() + 86_400_000);
    const ins = await parent.client
      .from('events')
      .insert({ household_id: householdId, title: locked('Dentist'), starts_at: start.toISOString(), ends_at: new Date(start.getTime() + 3_600_000).toISOString(), category: 'appointment' })
      .select('id')
      .single();
    expect(ins.error).toBeNull();
    eventId = ins.data!.id;
    await parent.client.from('event_members').insert({ event_id: eventId, user_id: kid.id, household_id: householdId });

    const seen = await kid.client.from('events').select('title, event_members(user_id)').eq('id', eventId).single();
    expect(unlocked(seen.data?.title)).toBe('Dentist');
    expect(seen.data?.event_members).toEqual([{ user_id: kid.id }]);

    await parent.client.from('events').update({ title: locked('Dentist (moved)') }).eq('id', eventId);
    const edited = await kid.client.from('events').select('title').eq('id', eventId).single();
    expect(unlocked(edited.data?.title)).toBe('Dentist (moved)');

    const notif = await kid.client.from('notifications').select('kind').eq('household_id', householdId);
    expect(notif.data?.some((n) => n.kind === 'event')).toBe(true);

    await parent.client.from('events').delete().eq('id', eventId);
    const gone = await kid.client.from('events').select('id').eq('id', eventId);
    expect(gone.data).toHaveLength(0);
  });
});

describe('tasks journey', () => {
  it('assigns a task, the child completes it, the dashboard updates', async () => {
    const ins = await parent.client
      .from('tasks')
      .insert({ household_id: householdId, title: locked('Tidy room'), assignee_id: kid.id, due_at: new Date(Date.now() - 60_000).toISOString() })
      .select('id')
      .single();
    expect(ins.error).toBeNull();

    const before = await parent.client.rpc('household_dashboard', { p_household: householdId });
    expect((before.data as { overdue_tasks: number }).overdue_tasks).toBe(1);

    const done = await kid.client.from('tasks').update({ status: 'done' }).eq('id', ins.data!.id).select('status, completed_by').single();
    expect(done.data).toEqual({ status: 'done', completed_by: kid.id });

    const after = await parent.client.rpc('household_dashboard', { p_household: householdId });
    expect((after.data as { overdue_tasks: number }).overdue_tasks).toBe(0);

    const activity = await parent.client.from('activity').select('verb').eq('household_id', householdId);
    expect(activity.data?.some((a) => a.verb === 'completed')).toBe(true);
  });

  it('blocks a child from reassigning or renaming', async () => {
    const t = await parent.client.from('tasks').insert({ household_id: householdId, title: locked('Feed cat'), assignee_id: kid.id }).select('id').single();
    const res = await kid.client.from('tasks').update({ title: locked('Skip it') }).eq('id', t.data!.id);
    expect(res.error?.code).toBe('42501');
  });
});

describe('shopping journey', () => {
  it('shares list updates between members', async () => {
    const list = await parent.client.from('shopping_lists').insert({ household_id: householdId, name: locked('Weekly shop') }).select('id').single();
    const listId = list.data!.id;
    const add = await kid.client.from('shopping_items').insert({ list_id: listId, household_id: householdId, name: locked('Milk'), quantity: locked('2') }).select('id').single();
    expect(add.error).toBeNull();
    await parent.client.from('shopping_items').update({ is_done: true }).eq('id', add.data!.id);
    const seen = await kid.client.from('shopping_items').select('is_done, done_by').eq('id', add.data!.id).single();
    expect(seen.data).toEqual({ is_done: true, done_by: parent.id });
  });
});

describe('chat and library journey', () => {
  it('sends family messages, tracks reads and keeps the library age-appropriate', async () => {
    const conv = await parent.client.rpc('household_conversation', { p_household: householdId });
    expect(conv.error).toBeNull();
    const sent = await parent.client.from('messages').insert({ conversation_id: conv.data!, body: locked('Dinner at 7') }).select('sender_id').single();
    expect(sent.data?.sender_id).toBe(parent.id);

    const seen = await kid.client.from('messages').select('body').eq('conversation_id', conv.data!);
    expect(seen.data?.map((m) => unlocked(m.body))).toEqual(['Dinner at 7']);
    const read = await kid.client.rpc('mark_conversation_read', { p_conversation: conv.data! });
    expect(read.error).toBeNull();
    const strangerRead = await stranger.client.from('messages').select('id').eq('conversation_id', conv.data!);
    expect(strangerRead.data).toHaveLength(0);

    const secret = await parent.client.from('library_items').insert({ household_id: householdId, title: locked('Passport renewal'), body: locked('Expires 2029'), adults_only: true });
    expect(secret.error).toBeNull();
    const link = await parent.client.from('library_items').insert({ household_id: householdId, kind: 'link', title: locked('School portal'), url: locked('https://school.example') });
    expect(link.error).toBeNull();
    const kidLib = await kid.client.from('library_items').select('title').eq('household_id', householdId);
    expect(kidLib.data?.map((i) => unlocked(i.title))).toEqual(['School portal']);
    // Anything readable is refused, so a phone can never save it by mistake.
    const readable = await parent.client.from('library_items').insert({ household_id: householdId, title: 'Not encrypted' });
    expect(readable.error?.code).toBe('22023');
  });
});

describe('WhatsApp-style chat', () => {
  it('shares a private photo, replies to it, and keeps it from outsiders', async () => {
    const conv = (await parent.client.rpc('household_conversation', { p_household: householdId })).data!;
    const path = `${conv}/test-${run}.png`;
    const png = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64'));
    const up = await parent.client.storage.from('chat-media').upload(path, png, { contentType: 'image/png' });
    expect(up.error).toBeNull();
    const photo = await parent.client.from('messages')
      .insert({ conversation_id: conv, attachment_path: path, attachment_kind: 'image', attachment_meta: { width: 1, height: 1 } })
      .select('id').single();
    expect(photo.error).toBeNull();

    const kidUrl = await kid.client.storage.from('chat-media').createSignedUrl(path, 60);
    expect(kidUrl.error).toBeNull();
    const fetched = await fetch(kidUrl.data!.signedUrl);
    expect(fetched.status).toBe(200);

    const strangerUrl = await stranger.client.storage.from('chat-media').createSignedUrl(path, 60);
    expect(strangerUrl.data).toBeNull();
    const strangerUpload = await stranger.client.storage.from('chat-media').upload(`${conv}/spam-${run}.png`, png, { contentType: 'image/png' });
    expect(strangerUpload.error).not.toBeNull();

    const reply = await kid.client.from('messages').insert({ conversation_id: conv, body: locked('Nice photo!'), reply_to: photo.data!.id }).select('reply_to').single();
    expect(reply.data?.reply_to).toBe(photo.data!.id);

    const reg = await kid.client.rpc('register_push_token', { p_token: `ExponentPushToken[kid${run}device]`, p_platform: 'android' });
    expect(reg.error).toBeNull();
    const peek = await parent.client.from('push_tokens').select('token');
    expect(peek.data).toEqual([]);

    // Deleting a photo message: file first (Storage API), then the message.
    const rm = await parent.client.storage.from('chat-media').remove([path]);
    expect(rm.error).toBeNull();
    const del = await parent.client.from('messages').delete().eq('id', photo.data!.id).select('id');
    expect(del.data).toHaveLength(1);
  });
});

describe('chat list and resending', () => {
  it('returns each chat with only its newest message, and accepts a message’s own id once', async () => {
    const conv = (await parent.client.rpc('household_conversation', { p_household: householdId })).data!;
    const id = crypto.randomUUID();
    const first = await parent.client.from('messages').insert({ id, conversation_id: conv, body: locked(`newest ${run}`) }).select('id').single();
    expect(first.data?.id).toBe(id);
    const again = await parent.client.from('messages').insert({ id, conversation_id: conv, body: locked(`newest ${run}`) });
    expect(again.error?.code).toBe('23505');

    const list = await kid.client
      .from('conversations')
      .select('id, conversation_members(user_id, last_read_at), messages(id, body, sender_id, created_at, attachment_kind)')
      .eq('household_id', householdId)
      .order('created_at', { referencedTable: 'messages', ascending: false })
      .limit(1, { referencedTable: 'messages' });
    expect(list.error).toBeNull();
    expect(list.data!.find((c) => c.id === conv)!.messages.map((m) => m.id)).toEqual([id]);
    const count = await kid.client.from('messages').select('id', { count: 'exact', head: true }).eq('conversation_id', conv).neq('sender_id', kid.id);
    expect(count.count).toBeGreaterThan(0);

    const outsider = await stranger.client.from('messages').insert({ id: crypto.randomUUID(), conversation_id: conv, body: locked('no') });
    expect(outsider.error).not.toBeNull();
  });
});

describe('realtime', () => {
  it('delivers new messages live and typing signals, but not to outsiders', async () => {
    const conv = (await parent.client.rpc('household_conversation', { p_household: householdId })).data!;
    const got: string[] = [];
    let typingFrom: string | null = null;
    let strangerGot = 0;
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const subscribed = (ch: ReturnType<Client['channel']>) =>
      new Promise<void>((resolve) => ch.subscribe((st) => st === 'SUBSCRIBED' && resolve()));
    // "Subscribed" only means the channel is open. Table changes start flowing
    // when the server says so, which takes longer on a freshly started stack.
    const watching = (ch: ReturnType<Client['channel']>) =>
      new Promise<void>((resolve, reject) => {
        ch.on('system', {}, (m: { extension?: string; status?: string; message?: string }) => {
          if (m.extension !== 'postgres_changes') return;
          if (m.status === 'ok') resolve();
          else reject(new Error(`Realtime: ${m.message}`));
        });
      });

    const kidChannel = kid.client
      .channel(`chat:${conv}`, { config: { broadcast: { self: false } } })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `conversation_id=eq.${conv}` },
        (p) => got.push(unlocked((p.new as { body: string }).body)!))
      .on('broadcast', { event: 'typing' }, ({ payload }) => { typingFrom = (payload as { userId: string }).userId; });
    const strangerChannel = stranger.client
      .channel(`spy:${conv}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, () => { strangerGot++; });
    const parentChannel = parent.client.channel(`chat:${conv}`, { config: { broadcast: { self: false } } });
    kid.client.realtime.setAuth((await kid.client.auth.getSession()).data.session!.access_token);
    stranger.client.realtime.setAuth((await stranger.client.auth.getSession()).data.session!.access_token);
    const ready = Promise.all([watching(kidChannel), watching(strangerChannel)]);
    await Promise.all([subscribed(kidChannel), subscribed(strangerChannel), subscribed(parentChannel)]);
    await ready;

    await parentChannel.send({ type: 'broadcast', event: 'typing', payload: { userId: parent.id } });
    await parent.client.from('messages').insert({ conversation_id: conv, body: locked(`live ${run}`) });
    for (let i = 0; i < 20 && !got.includes(`live ${run}`); i++) await wait(250);

    expect(got).toContain(`live ${run}`);
    expect(typingFrom).toBe(parent.id);
    expect(strangerGot).toBe(0);
    await Promise.all([kid.client.removeAllChannels(), stranger.client.removeAllChannels(), parent.client.removeAllChannels()]);
  }, 45000);
});

describe('security', () => {
  it('hides everything from a stranger', async () => {
    const households = await stranger.client.from('households').select('id').eq('id', householdId);
    expect(households.data).toHaveLength(0);
    for (const table of ['household_members', 'events', 'tasks', 'shopping_lists', 'shopping_items', 'announcements', 'activity', 'library_items'] as const) {
      const res = await stranger.client.from(table).select('household_id').eq('household_id', householdId);
      expect({ table, rows: res.data?.length ?? 0 }).toEqual({ table, rows: 0 });
    }
    const profiles = await stranger.client.from('profiles').select('id').in('id', [parent.id, kid.id]);
    expect(profiles.data).toHaveLength(0);
  });

  it('rejects writes into another household', async () => {
    const res = await stranger.client.from('tasks').insert({ household_id: householdId, title: locked('Spam') });
    expect(res.error?.code).toBe('42501');
    const dash = await stranger.client.rpc('household_dashboard', { p_household: householdId });
    expect(dash.error?.code).toBe('42501');
  });

  it('prevents self-elevation and anonymous access', async () => {
    const elevate = await kid.client.rpc('update_member', { p_household: householdId, p_user: kid.id, p_role: 'admin' });
    expect(elevate.error?.code).toBe('42501');
    const anon = createClient<Database>(URL, KEY, { auth: { persistSession: false } });
    const anonRead = await anon.from('households').select('*');
    expect(anonRead.data ?? []).toHaveLength(0);
    const anonRpc = await anon.rpc('create_household', { p_name: 'x' });
    expect(anonRpc.error).not.toBeNull();
  });
});

describe('privacy rights', () => {
  it('exports and then permanently deletes an account', async () => {
    const temp = await account('Leaver');
    const home = await temp.client.rpc('create_household', { p_name: `Leaver ${run}` });
    expect(home.error).toBeNull();

    const exported = await temp.client.rpc('export_my_data');
    expect(exported.error).toBeNull();
    expect(JSON.stringify(exported.data)).toContain('Leaver');

    const del = await temp.client.rpc('delete_account');
    expect(del.error).toBeNull();
    const after = await temp.client.from('profiles').select('id').eq('id', temp.id);
    expect(after.data ?? []).toHaveLength(0);
    const relogin = await temp.client.auth.signInWithPassword({ email: `Leaver.${run}@onehome.test`, password: 'Passw0rd!test' });
    expect(relogin.error).not.toBeNull();
  });

  it('stops an owner with family members from deleting by accident', async () => {
    const res = await parent.client.rpc('delete_account');
    expect(res.error?.message).toMatch(/Transfer ownership/);
  });
});
