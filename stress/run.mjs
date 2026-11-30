// OneHome backend stress test. LOCAL STACK ONLY.
//
// Seeds a realistic multi-household dataset, then drives concurrent API
// traffic as many signed-in users and checks correctness under load:
// isolation between households, single-use invitations, singleton chats,
// the write rate limiter and query plans on large tables.
//
//   npx supabase start && node stress/run.mjs
//
// It refuses to run against anything but 127.0.0.1 so it can never touch the
// hosted project or use paid quota.

import { execFileSync } from 'node:child_process';
import { createHmac, randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

const HOUSEHOLDS = Number(process.env.STRESS_HOUSEHOLDS ?? 40);
const MEMBERS = 4; // owner + 3
const VUS = Number(process.env.STRESS_VUS ?? 60);
const ITERATIONS = Number(process.env.STRESS_ITERATIONS ?? 25);
const BIG_TASKS = Number(process.env.STRESS_BIG_TASKS ?? 20000);

// ---------------------------------------------------------------- local env
const env = Object.fromEntries(
  execFileSync('npx', ['supabase', 'status', '-o', 'env'], { encoding: 'utf8' })
    .split('\n')
    .filter((l) => l.includes('='))
    .map((l) => {
      const i = l.indexOf('=');
      return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, '')];
    }),
);
const API = env.API_URL;
if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(API ?? '')) {
  console.error(`Refusing to run: API_URL is ${API}, not the local stack.`);
  process.exit(1);
}
const ANON = env.ANON_KEY;
const SERVICE = env.SERVICE_ROLE_KEY;
const JWT_SECRET = env.JWT_SECRET;

const psql = (sql) =>
  execFileSync('docker', ['exec', '-i', 'supabase_db_onehome', 'psql', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-tA'], {
    input: sql,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  }).trim();

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
function mintJwt(sub) {
  const now = Math.floor(Date.now() / 1000);
  const head = b64({ alg: 'HS256', typ: 'JWT' });
  const body = b64({ sub, role: 'authenticated', aud: 'authenticated', iat: now, exp: now + 3600 });
  const sig = createHmac('sha256', JWT_SECRET).update(`${head}.${body}`).digest('base64url');
  return `${head}.${body}.${sig}`;
}
const clientFor = (userId) =>
  createClient(API, ANON, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${mintJwt(userId)}` } },
  });

// ---------------------------------------------------------------- metrics
const samples = new Map();
async function timed(name, fn) {
  const t = performance.now();
  let ok = true;
  let err;
  try {
    const res = await fn();
    if (res && res.error) {
      ok = false;
      err = res.error;
    }
    return res;
  } catch (e) {
    ok = false;
    err = e;
  } finally {
    const ms = performance.now() - t;
    const s = samples.get(name) ?? { ms: [], errors: 0, lastError: null };
    s.ms.push(ms);
    if (!ok) {
      s.errors++;
      s.lastError = err?.code ?? err?.message ?? String(err);
    }
    samples.set(name, s);
  }
}
const pct = (arr, p) => {
  const a = [...arr].sort((x, y) => x - y);
  return a[Math.min(a.length - 1, Math.floor((p / 100) * a.length))] ?? 0;
};

const results = { checks: [] };
function check(name, pass, detail = '') {
  results.checks.push({ name, pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
}

// ---------------------------------------------------------------- seed
console.log(`Seeding ${HOUSEHOLDS} households x ${MEMBERS} members…`);
const tag = Date.now().toString(36);
const t0 = performance.now();
const seedSql = `
do $$
declare
  h uuid; u uuid; owner uuid; c uuid; l uuid;
begin
  for i in 1..${HOUSEHOLDS} loop
    h := gen_random_uuid();
    for m in 1..${MEMBERS} loop
      u := gen_random_uuid();
      insert into auth.users (id, email, raw_user_meta_data, aud, role, instance_id)
        values (u, 'st_${tag}_' || i || '_' || m || '@stress.test', jsonb_build_object('display_name', 'User ' || i || '-' || m),
                'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000');
      if m = 1 then
        owner := u;
        insert into public.households (id, name, created_by) values (h, 'Stress ${tag} ' || i, u);
      end if;
      insert into public.household_members (household_id, user_id, role)
        values (h, u, (array['owner','adult','teen','child'])[m]::public.household_role);
    end loop;
    insert into public.tasks (household_id, title, priority, status, due_at, created_by, assignee_id)
      select h, 'Task ' || g, (array['low','normal','high'])[1 + g % 3]::public.task_priority,
             (case when g % 4 = 0 then 'done' else 'open' end)::public.task_status,
             now() + make_interval(days => (g % 60) - 20), owner, owner
      from generate_series(1, 300) g;
    insert into public.events (household_id, title, starts_at, ends_at, created_by)
      select h, 'Event ' || g, now() + make_interval(hours => g * 7 - 300), now() + make_interval(hours => g * 7 - 299), owner
      from generate_series(1, 100) g;
    insert into public.shopping_lists (household_id, name, created_by) values (h, 'Weekly', owner) returning id into l;
    insert into public.shopping_items (list_id, household_id, name, created_by)
      select l, h, 'Item ' || g, owner from generate_series(1, 200) g;
    insert into public.conversations (household_id, kind, created_by) values (h, 'household', owner) returning id into c;
    insert into public.messages (conversation_id, sender_id, body, created_at)
      select c, owner, 'Message ' || g, now() - make_interval(mins => g) from generate_series(1, 500) g;
  end loop;
end $$;
analyze public.tasks, public.events, public.shopping_items, public.messages, public.household_members, public.households;
select json_agg(json_build_object('h', household_id, 'u', user_id, 'r', role) order by household_id, role)
from public.household_members m join public.households x on x.id = m.household_id where x.name like 'Stress ${tag} %';
`;
const roster = JSON.parse(psql(seedSql).split('\n').pop());
const seedMs = performance.now() - t0;
const households = new Map();
for (const r of roster) {
  const list = households.get(r.h) ?? [];
  list.push(r);
  households.set(r.h, list);
}
const hids = [...households.keys()];
console.log(`Seeded ${roster.length} users and ~${HOUSEHOLDS * 1100} rows in ${(seedMs / 1000).toFixed(1)}s`);

// One very large household to check worst-case query plans.
const big = hids[0];
psql(`insert into public.tasks (household_id, title, status, due_at)
      select '${big}', 'Big ' || g, (case when g % 5 = 0 then 'done' else 'open' end)::public.task_status, now() + make_interval(hours => g % 2000)
      from generate_series(1, ${BIG_TASKS}) g; analyze public.tasks;`);
const totals = psql(`select (select count(*) from public.tasks) || ',' || (select count(*) from public.messages) || ',' || (select count(*) from public.events) || ',' || (select count(*) from public.shopping_items)`).split(',');
console.log(`Totals: tasks ${totals[0]}, messages ${totals[1]}, events ${totals[2]}, items ${totals[3]}`);

const listIds = new Map(
  JSON.parse(psql(`select json_agg(json_build_array(household_id, id)) from public.shopping_lists where household_id in (${hids.map((h) => `'${h}'`).join(',')})`)).map(
    ([h, id]) => [h, id],
  ),
);
const convIds = new Map(
  JSON.parse(psql(`select json_agg(json_build_array(household_id, id)) from public.conversations where kind = 'household' and household_id in (${hids.map((h) => `'${h}'`).join(',')})`)).map(
    ([h, id]) => [h, id],
  ),
);

// ---------------------------------------------------------------- load
console.log(`\nLoad: ${VUS} concurrent users x ${ITERATIONS} iterations…`);
const users = roster.filter((r) => r.r !== 'child'); // children are read-mostly; included below
const children = roster.filter((r) => r.r === 'child');
let isolationLeaks = 0;
const loadStart = performance.now();

async function virtualUser(i) {
  const me = users[i % users.length];
  const db = clientFor(me.u);
  const h = me.h;
  const other = hids[(hids.indexOf(h) + 1) % hids.length];
  const from = new Date(Date.now() - 7 * 864e5).toISOString();
  const to = new Date(Date.now() + 35 * 864e5).toISOString();
  for (let n = 0; n < ITERATIONS; n++) {
    await timed('dashboard rpc', () => db.rpc('household_dashboard', { p_household: h }));
    await timed('tasks: open list', () =>
      db.from('tasks').select('*').eq('household_id', h).neq('status', 'done').order('due_at', { ascending: true, nullsFirst: false }).limit(200),
    );
    await timed('events: month range', () =>
      db.from('events').select('*, event_members(user_id)').eq('household_id', h).gte('starts_at', from).lt('starts_at', to).order('starts_at'),
    );
    await timed('lists: items', () => db.from('shopping_items').select('*').eq('list_id', listIds.get(h)).order('created_at'));
    await timed('chat: latest page', () =>
      db.from('messages').select('*').eq('conversation_id', convIds.get(h)).order('created_at', { ascending: false }).limit(100),
    );
    await timed('activity feed', () => db.from('activity').select('*').eq('household_id', h).order('created_at', { ascending: false }).limit(8));
    await timed('write: add task', () => db.from('tasks').insert({ household_id: h, title: `Load ${i}-${n}` }).select('id').single());
    await timed('write: add item', () =>
      db.from('shopping_items').insert({ list_id: listIds.get(h), household_id: h, name: `Load ${i}-${n}` }).select('id').single(),
    );
    if (n % 3 === 0) await timed('write: send message', () => db.from('messages').insert({ conversation_id: convIds.get(h), body: `Load ${i}-${n}` }));
    // Isolation probe: try to read another household's data mid-load.
    if (n % 5 === 0) {
      const leak = await db.from('tasks').select('id').eq('household_id', other).limit(1);
      const leakMsg = await db.from('messages').select('id').eq('conversation_id', convIds.get(other)).limit(1);
      if ((leak.data?.length ?? 0) + (leakMsg.data?.length ?? 0) > 0) isolationLeaks++;
    }
  }
}
async function childUser(i) {
  const me = children[i % children.length];
  const db = clientFor(me.u);
  for (let n = 0; n < ITERATIONS; n++) {
    await timed('dashboard rpc', () => db.rpc('household_dashboard', { p_household: me.h }));
    const r = await db.from('tasks').insert({ household_id: me.h, title: 'child should fail' });
    if (!r.error) isolationLeaks++;
  }
}
await Promise.all([
  ...Array.from({ length: VUS }, (_, i) => virtualUser(i)),
  ...Array.from({ length: Math.max(4, Math.floor(VUS / 10)) }, (_, i) => childUser(i)),
]);
const loadMs = performance.now() - loadStart;
const totalRequests = [...samples.values()].reduce((a, s) => a + s.ms.length, 0);

console.log('\nLatency (ms)                 count    p50    p95    p99    max  errors');
for (const [name, s] of samples) {
  console.log(
    `${name.padEnd(28)} ${String(s.ms.length).padStart(6)} ${pct(s.ms, 50).toFixed(0).padStart(6)} ${pct(s.ms, 95).toFixed(0).padStart(6)} ${pct(s.ms, 99)
      .toFixed(0)
      .padStart(6)} ${Math.max(...s.ms).toFixed(0).padStart(6)} ${String(s.errors).padStart(7)}${s.lastError ? `  last: ${s.lastError}` : ''}`,
  );
}
console.log(`Throughput: ${totalRequests} requests in ${(loadMs / 1000).toFixed(1)}s = ${(totalRequests / (loadMs / 1000)).toFixed(0)} req/s`);

const totalErrors = [...samples.values()].reduce((a, s) => a + s.errors, 0);
check('no request errors under load', totalErrors === 0, `${totalErrors} errors / ${totalRequests}`);
check('no cross-household reads or child writes under load', isolationLeaks === 0, `${isolationLeaks} leaks`);
const reads = ['tasks: open list', 'events: month range', 'chat: latest page', 'lists: items'].flatMap((k) => samples.get(k)?.ms ?? []);
const P95_LIMIT = Number(process.env.STRESS_P95_MS ?? 1000);
check(`read p95 under ${P95_LIMIT} ms with ${VUS} concurrent users`, pct(reads, 95) < P95_LIMIT, `p95 ${pct(reads, 95).toFixed(0)} ms`);

// ---------------------------------------------------------------- concurrency correctness
console.log('\nConcurrency checks…');
{
  const [ownerRow] = households.get(hids[1]).filter((r) => r.r === 'owner');
  const owner = clientFor(ownerRow.u);
  const inv = await owner.rpc('create_invitation', { p_household: hids[1], p_role: 'adult' });
  const code = inv.data[0].code;
  const racers = psql(`
    insert into auth.users (id, email, aud, role, instance_id)
    select gen_random_uuid(), 'racer_${tag}_' || g || '@stress.test', 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000'
    from generate_series(1, 20) g returning id;`)
    .split('\n')
    .filter((l) => /^[0-9a-f-]{36}$/.test(l));
  const outcomes = await Promise.all(racers.map((id) => clientFor(id).rpc('accept_invitation', { p_code: code })));
  const wins = outcomes.filter((o) => !o.error).length;
  check('an invite code is accepted exactly once by 20 simultaneous people', wins === 1, `${wins} succeeded`);
}
{
  const h = hids[2];
  psql(`delete from public.conversations where household_id = '${h}' and kind = 'household';`);
  const members = households.get(h);
  const ids = await Promise.all(Array.from({ length: 20 }, (_, i) => clientFor(members[i % members.length].u).rpc('household_conversation', { p_household: h })));
  const distinct = new Set(ids.map((r) => r.data)).size;
  const errors = ids.filter((r) => r.error).length;
  check('20 simultaneous opens create one household chat', distinct === 1 && errors === 0, `${distinct} chat(s), ${errors} errors`);
}
{
  const [ownerRow] = households.get(hids[3]).filter((r) => r.r === 'owner');
  const db = clientFor(ownerRow.u);
  const conv = convIds.get(hids[3]);
  const res = await Promise.all(Array.from({ length: 75 }, (_, i) => db.from('messages').insert({ conversation_id: conv, body: `flood ${i}` })));
  const ok = res.filter((r) => !r.error).length;
  const limited = res.filter((r) => r.error?.code === 'P0429').length;
  check('message flood is capped at 60 per minute per person', ok <= 60 && limited >= 15, `${ok} accepted, ${limited} rate-limited`);
}
{
  const members = households.get(hids[4]);
  const [ownerRow] = members.filter((r) => r.r === 'owner');
  const task = await clientFor(ownerRow.u).from('tasks').insert({ household_id: hids[4], title: 'Race to complete' }).select('id').single();
  await Promise.all(members.map((m) => clientFor(m.u).from('tasks').update({ status: 'done' }).eq('id', task.data.id)));
  const spawned = psql(`select count(*) from public.tasks where household_id = '${hids[4]}' and title = 'Race to complete'`);
  check('simultaneous completion of one task stays consistent', Number(spawned) === 1, `${spawned} row(s)`);
}

// ---------------------------------------------------------------- query plans
console.log('\nQuery plans on the large household (as a signed-in member)…');
const bigOwner = households.get(big).find((r) => r.r === 'owner').u;
const plan = (sql) =>
  psql(`begin; set local role authenticated; select set_config('request.jwt.claims', '{"sub":"${bigOwner}","role":"authenticated"}', true);
        explain (analyze, format json) ${sql}; rollback;`)
    .split('\n')
    .filter((l) => !/^(BEGIN|SET|ROLLBACK|\s*$)/.test(l) && !/^[0-9a-f-]{36}|^\{"sub/.test(l))
    .join('\n')
    .replace(/^[^\[]*/, '');
const plans = {
  'open tasks (20k+ rows in household)': `select * from public.tasks where household_id = '${big}' and status <> 'done' order by due_at limit 200`,
  'dashboard counts': `select public.household_dashboard('${big}')`,
  'latest chat page': `select * from public.messages where conversation_id = '${convIds.get(big)}' order by created_at desc limit 100`,
};
for (const [name, sql] of Object.entries(plans)) {
  const p = JSON.parse(plan(sql))[0];
  const text = JSON.stringify(p.Plan);
  const usesIndex = /Index/.test(text);
  console.log(`  ${name.padEnd(38)} ${p['Execution Time'].toFixed(1).padStart(7)} ms  ${usesIndex ? 'index' : 'seq scan'}`);
  check(`${name} runs under 100 ms`, p['Execution Time'] < 100, `${p['Execution Time'].toFixed(1)} ms`);
}

// ---------------------------------------------------------------- cleanup
psql(`delete from public.households where name like 'Stress ${tag} %';
      delete from auth.users where email like 'st\\_${tag}\\_%' or email like 'racer\\_${tag}\\_%';`);
const failed = results.checks.filter((c) => !c.pass).length;
console.log(`\n${results.checks.length - failed}/${results.checks.length} checks passed. Test data removed.`);
process.exit(failed ? 1 : 0);
