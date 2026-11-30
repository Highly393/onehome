// Seeds a demo family into the LOCAL stack for screenshots. Local only.
import { execFileSync } from 'node:child_process';
import { createClient } from '@supabase/supabase-js';

const env = Object.fromEntries(
  execFileSync('npx', ['supabase', 'status', '-o', 'env'], { encoding: 'utf8' })
    .split('\n').filter((l) => l.includes('='))
    .map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, '')]; }),
);
if (!/^http:\/\/127\.0\.0\.1:/.test(env.API_URL)) throw new Error('local only');
const must = (r) => { if (r.error) throw new Error(JSON.stringify(r.error)); return r; };
const admin = createClient(env.API_URL, env.SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const PASSWORD = 'Preview123';
const people = [
  ['sara@demo.onehome', 'Sara', '#10B981'],
  ['omar@demo.onehome', 'Omar', '#0EA5E9'],
  ['layla@demo.onehome', 'Layla', '#8B5CF6'],
  ['adam@demo.onehome', 'Adam', '#F59E0B'],
];
const clients = [];
for (const [email, name, color] of people) {
  const { data, error } = await admin.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true, user_metadata: { display_name: name } });
  if (error) throw error;
  const c = createClient(env.API_URL, env.ANON_KEY, { auth: { persistSession: false } });
  await c.auth.signInWithPassword({ email, password: PASSWORD });
  await c.from('profiles').update({ avatar_color: color, timezone: 'Asia/Dubai', onboarded_at: new Date().toISOString() }).eq('id', data.user.id);
  clients.push({ c, id: data.user.id, name });
}
const [sara, omar, layla, adam] = clients;
const h = (await sara.c.rpc('create_household', { p_name: 'The Rahman Family', p_kind: 'family', p_timezone: 'Asia/Dubai', p_title: 'Mum' })).data;
for (const [who, role, title] of [[omar, 'admin', 'Dad'], [layla, 'teen', null], [adam, 'child', null]]) {
  const inv = await sara.c.rpc('create_invitation', { p_household: h, p_role: role });
  await who.c.rpc('accept_invitation', { p_code: inv.data[0].code, p_title: title });
}
const day = (d, hh = 9, mm = 0) => { const x = new Date(); x.setDate(x.getDate() + d); x.setHours(hh, mm, 0, 0); return x.toISOString(); };
const ev = async (by, title, category, s, e, extra = {}) => by.c.from('events').insert({ household_id: h, title, category, starts_at: s, ends_at: e, ...extra }).select('id').single();
await ev(sara, 'Swimming lesson', 'school', day(0, 16), day(0, 17), { location: 'Hamdan Sports Complex' });
await ev(omar, 'Dentist — Adam', 'appointment', day(1, 10), day(1, 11), { location: 'Smile Clinic' });
await ev(sara, 'Grandma visits', 'social', day(2, 18), day(2, 21));
await ev(omar, 'Parent–teacher meeting', 'school', day(4, 15, 30), day(4, 16, 30));
await ev(sara, 'Family movie night', 'social', day(5, 19), day(5, 22), { recurrence: 'weekly' });
await ev(layla, 'Football practice', 'general', day(3, 17), day(3, 18, 30), { recurrence: 'weekly' });
await ev(omar, 'Pay school fees', 'general', day(8, 9), day(8, 10));
const task = (by, title, priority, due, assignee, extra = {}) => by.c.from('tasks').insert({ household_id: h, title, priority, due_at: due, assignee_id: assignee, ...extra });
await task(sara, 'Pack swim bag', 'normal', day(0, 15), layla.id);
await task(omar, 'Renew car registration', 'high', day(-1, 18), omar.id);
await task(sara, 'Tidy your room', 'normal', day(0, 19), adam.id, { recurrence: 'weekly' });
await task(sara, 'Order birthday cake', 'high', day(2, 12), sara.id);
await task(omar, 'Water the plants', 'low', day(1, 8), layla.id, { recurrence: 'daily' });
await task(sara, 'Book summer holiday', 'normal', day(10, 12), omar.id);
const list = (await sara.c.from('shopping_lists').insert({ household_id: h, name: 'Weekly groceries', kind: 'grocery' }).select('id').single()).data.id;
await omar.c.from('shopping_lists').insert({ household_id: h, name: 'Pharmacy', kind: 'custom' });
for (const [by, name, quantity, category, done] of [
  [sara, 'Milk', '2 L', 'Dairy', false], [sara, 'Eggs', '12', 'Dairy', false], [omar, 'Bananas', '1 bunch', 'Produce', true],
  [layla, 'Cereal', null, 'Pantry', false], [sara, 'Tomatoes', '1 kg', 'Produce', false], [omar, 'Chicken', '1.5 kg', 'Meat', false],
  [layla, 'Orange juice', null, 'Drinks', true], [sara, 'Bread', '2', 'Bakery', false],
]) await by.c.from('shopping_items').insert({ list_id: list, household_id: h, name, quantity, category, is_done: done });
await sara.c.from('announcements').insert({ household_id: h, title: 'Grandma arrives Thursday', body: 'Please keep the guest room tidy and be home by 6 for dinner together.', is_important: true });
await omar.c.from('announcements').insert({ household_id: h, title: 'New Wi-Fi password', body: 'It’s in the family library under “Home Wi-Fi”.' });
await sara.c.from('reminders').insert({ household_id: h, scope: 'household', title: 'Bins out tonight', remind_at: day(0, 21) });
await sara.c.from('library_items').insert({ household_id: h, kind: 'note', title: 'Home Wi-Fi', body: 'Network: Rahman-Home\nPassword is on the router label.' });
await omar.c.from('library_items').insert({ household_id: h, kind: 'contact', title: 'Dr Amina (paediatrician)', body: '04 123 4567 · Smile Clinic, opens 8am' });
await sara.c.from('library_items').insert({ household_id: h, kind: 'link', title: 'School portal', url: 'https://school.example' });
await omar.c.from('library_items').insert({ household_id: h, kind: 'document', title: 'Passports', body: 'In the blue folder, top drawer. Renew Adam’s by March.', adults_only: true });
const conv = (await sara.c.rpc('household_conversation', { p_household: h })).data;
for (const [who, body] of [
  [omar, 'I’ll pick up Adam from school today 👍'],
  [layla, 'Can someone grab cereal? We’re out'],
  [sara, 'Added it to the list'],
  [adam, 'Can we have pizza for movie night?'],
  [omar, 'Deal 🍕'],
]) { await who.c.from('messages').insert({ conversation_id: conv, body }); await new Promise((r) => setTimeout(r, 30)); }
await layla.c.from('tasks').update({ status: 'done' }).eq('title', 'Pack swim bag');
console.log('Seeded demo household', h);
