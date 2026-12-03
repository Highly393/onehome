-- Family memories: family only (no helpers, no outsiders), encrypted text,
-- photos only in their own memory's folder, and storage access to match.
begin;
create extension if not exists pgtap with schema extensions;
select plan(29);

insert into auth.users (id, email, raw_user_meta_data, aud, role) values
  ('a1000000-0000-0000-0000-00000000000a', 'm1@test.dev', '{"display_name":"Mum"}', 'authenticated', 'authenticated'),
  ('a1000000-0000-0000-0000-00000000000b', 'm2@test.dev', '{"display_name":"Kid"}', 'authenticated', 'authenticated'),
  ('a1000000-0000-0000-0000-00000000000c', 'm3@test.dev', '{"display_name":"Nanny"}', 'authenticated', 'authenticated'),
  ('a1000000-0000-0000-0000-00000000000d', 'm4@test.dev', '{"display_name":"Stranger"}', 'authenticated', 'authenticated');

create function pg_temp.login(p uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;
create temp table ctx (k text primary key, v text) on commit drop;
grant all on ctx to authenticated;
create function pg_temp.v(p text) returns uuid language sql as $$ select v::uuid from ctx where k = p $$;

select pg_temp.login('a1000000-0000-0000-0000-00000000000a');
insert into ctx values ('H', public.create_household('Memory family')::text);
insert into ctx select 'i1', code from public.create_invitation(pg_temp.v('H'), 'child');
insert into ctx select 'i2', code from public.create_invitation(pg_temp.v('H'), 'helper');
select pg_temp.login('a1000000-0000-0000-0000-00000000000b');
select public.accept_invitation((select v from ctx where k = 'i1'));
select pg_temp.login('a1000000-0000-0000-0000-00000000000c');
select public.accept_invitation((select v from ctx where k = 'i2'));
select pg_temp.login('a1000000-0000-0000-0000-00000000000d');
insert into ctx values ('H2', public.create_household('Other family')::text);

-- Encrypted text only ---------------------------------------------------------
select pg_temp.login('a1000000-0000-0000-0000-00000000000a');
select throws_ok(format($$ insert into public.memories (household_id, title) values (%L, 'Trip to Oman') $$, pg_temp.v('H')),
  '22023', null, 'a readable title is rejected');
select throws_ok(format($$ insert into public.memories (household_id, title, place) values (%L, 'oh1.1.QUJD', 'Muscat') $$, pg_temp.v('H')),
  '22023', null, 'a readable place is rejected');
select lives_ok(format($$ insert into public.memories (household_id, title, note, place, happened_on) values (%L, 'oh1.1.VHJpcA==', 'oh1.1.Tm90ZQ==', 'oh1.1.TXVzY2F0', '2026-11-20') $$, pg_temp.v('H')),
  'an encrypted memory is accepted');
insert into ctx select 'M', id::text from public.memories where household_id = pg_temp.v('H');
select throws_ok(format($$ insert into public.memories (household_id, title, happened_on) values (%L, 'oh1.1.QUJD', current_date + 30) $$, pg_temp.v('H')),
  '23514', null, 'a memory can''t be dated in the future');

-- Who can see and post --------------------------------------------------------
select pg_temp.login('a1000000-0000-0000-0000-00000000000b');
select is((select count(*)::int from public.memories), 1, 'a child sees family memories');
select lives_ok(format($$ insert into public.memories (household_id, title) values (%L, 'oh1.1.UGFyaw==') $$, pg_temp.v('H')),
  'a child can share a memory');
insert into ctx select 'KM', id::text from public.memories where created_by = 'a1000000-0000-0000-0000-00000000000b';
select pg_temp.login('a1000000-0000-0000-0000-00000000000c');
select is((select count(*)::int from public.memories), 0, 'a helper does not see family memories');
select throws_ok(format($$ insert into public.memories (household_id, title) values (%L, 'oh1.1.QUJD') $$, pg_temp.v('H')),
  '42501', null, 'a helper can''t post memories');
select pg_temp.login('a1000000-0000-0000-0000-00000000000d');
select is((select count(*)::int from public.memories), 0, 'an outsider sees nothing');
select throws_ok(format($$ insert into public.memories (household_id, title) values (%L, 'oh1.1.QUJD') $$, pg_temp.v('H')),
  '42501', null, 'an outsider can''t post into another family');

-- Notifications -----------------------------------------------------------------
select pg_temp.login('a1000000-0000-0000-0000-00000000000a');
set local role postgres;
select ok(exists (select 1 from public.notifications where user_id = 'a1000000-0000-0000-0000-00000000000b' and kind = 'memory' and body = 'Mum shared a memory'),
  'family hears about a new memory, without its content');
select ok(not exists (select 1 from public.notifications where user_id = 'a1000000-0000-0000-0000-00000000000c' and kind = 'memory'),
  'the helper is not notified');

-- Photos ------------------------------------------------------------------------
select pg_temp.login('a1000000-0000-0000-0000-00000000000a');
select lives_ok(format($$ insert into public.memory_photos (memory_id, household_id, path, key_version) values (%L, %L, %L, 1) $$,
  pg_temp.v('M'), pg_temp.v('H'), pg_temp.v('H') || '/' || pg_temp.v('M') || '/p1.bin'), 'a photo is added to my memory');
select throws_ok(format($$ insert into public.memory_photos (memory_id, household_id, path, key_version) values (%L, %L, %L, 1) $$,
  pg_temp.v('M'), pg_temp.v('H'), pg_temp.v('H') || '/' || pg_temp.v('KM') || '/p2.bin'), '42501', null, 'a photo path must be in its own memory''s folder');
select throws_ok(format($$ insert into public.memory_photos (memory_id, household_id, path, key_version) values (%L, %L, %L, 1) $$,
  pg_temp.v('KM'), pg_temp.v('H'), pg_temp.v('H') || '/' || pg_temp.v('KM') || '/p3.bin'), '42501', null, 'I can''t add photos to someone else''s memory');

-- Storage -----------------------------------------------------------------------
select lives_ok(format($$ insert into storage.objects (bucket_id, name, owner_id) values ('family-memories', %L, 'a1000000-0000-0000-0000-00000000000a') $$,
  pg_temp.v('H') || '/' || pg_temp.v('M') || '/p1.bin'), 'upload into my memory''s folder');
select throws_ok(format($$ insert into storage.objects (bucket_id, name, owner_id) values ('family-memories', %L, 'a1000000-0000-0000-0000-00000000000a') $$,
  pg_temp.v('H') || '/' || pg_temp.v('KM') || '/x.bin'), '42501', null, 'no uploads into someone else''s memory');
select throws_ok($$ insert into storage.objects (bucket_id, name, owner_id) values ('family-memories', 'not-a-folder/x.bin', 'a1000000-0000-0000-0000-00000000000a') $$,
  '42501', null, 'no uploads outside a household folder');
select pg_temp.login('a1000000-0000-0000-0000-00000000000b');
select is((select count(*)::int from storage.objects where bucket_id = 'family-memories'), 1, 'family can download memory photos');
select pg_temp.login('a1000000-0000-0000-0000-00000000000c');
select is((select count(*)::int from storage.objects where bucket_id = 'family-memories'), 0, 'a helper can''t download memory photos');
select pg_temp.login('a1000000-0000-0000-0000-00000000000d');
select is((select count(*)::int from storage.objects where bucket_id = 'family-memories'), 0, 'an outsider can''t download memory photos');
select throws_ok(format($$ insert into storage.objects (bucket_id, name, owner_id) values ('family-memories', %L, 'a1000000-0000-0000-0000-00000000000d') $$,
  pg_temp.v('H') || '/' || pg_temp.v('M') || '/evil.bin'), '42501', null, 'an outsider can''t upload into a family folder');

-- Hearts, edits and deletes -----------------------------------------------------
select pg_temp.login('a1000000-0000-0000-0000-00000000000b');
select lives_ok(format($$ insert into public.memory_hearts (memory_id) values (%L) $$, pg_temp.v('M')), 'family can heart a memory');
select is((select count(*)::int from public.memory_hearts where memory_id = pg_temp.v('M')), 1, 'hearts are visible to family');
update public.memories set title = 'oh1.1.SGFja2Vk' where id = pg_temp.v('M');
select pg_temp.login('a1000000-0000-0000-0000-00000000000a');
select is((select title from public.memories where id = pg_temp.v('M')), 'oh1.1.VHJpcA==', 'only the poster can edit a memory');
select lives_ok(format($$ update public.memories set title = 'oh1.1.TmV3' where id = %L $$, pg_temp.v('M')), 'the poster edits their memory');
select pg_temp.login('a1000000-0000-0000-0000-00000000000b');
delete from public.memories where id = pg_temp.v('M');
select pg_temp.login('a1000000-0000-0000-0000-00000000000a');
select is((select count(*)::int from public.memories where id = pg_temp.v('M')), 1, 'a child can''t delete someone else''s memory');
delete from public.memories where id = pg_temp.v('KM');
select is((select count(*)::int from public.memories where id = pg_temp.v('KM')), 0, 'a parent can remove any memory');
select is((select count(*)::int from public.memory_photos where memory_id = pg_temp.v('M')), 1, 'photos stay with their memory');

select * from finish();
rollback;
