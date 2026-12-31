-- End-to-end encryption: the server only accepts ciphertext, never quotes
-- content, and hands out family keys only to members.
begin;
create extension if not exists pgtap with schema extensions;
select plan(30);

insert into auth.users (id, email, raw_user_meta_data, aud, role) values
  ('90000000-0000-0000-0000-00000000000a', 'e1@test.dev', '{"display_name":"Mum"}', 'authenticated', 'authenticated'),
  ('90000000-0000-0000-0000-00000000000b', 'e2@test.dev', '{"display_name":"Teen"}', 'authenticated', 'authenticated'),
  ('90000000-0000-0000-0000-00000000000c', 'e3@test.dev', '{"display_name":"Stranger"}', 'authenticated', 'authenticated');

create function pg_temp.login(p uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;
create temp table ctx (k text primary key, v text) on commit drop;
grant all on ctx to authenticated;
create function pg_temp.v(p text) returns uuid language sql as $$ select v::uuid from ctx where k = p $$;

-- 43 base64 chars + '=' is a 32-byte public key.
create function pg_temp.pk(c text) returns text language sql as $$ select repeat(c, 43) || '=' $$;

select pg_temp.login('90000000-0000-0000-0000-00000000000a');
insert into ctx values ('H', public.create_household('Secret family')::text);
insert into ctx select 'code', code from public.create_invitation(pg_temp.v('H'), 'teen');

-- Ciphertext only ---------------------------------------------------------
select throws_ok(format($$ insert into public.tasks (household_id, title) values (%L, 'Buy milk') $$, pg_temp.v('H')),
  '22023', null, 'a readable task title is rejected');
select lives_ok(format($$ insert into public.tasks (household_id, title, description) values (%L, 'oh1.1.QnV5IG1pbGs=', 'oh1.1.ZGV0YWlscw==') $$, pg_temp.v('H')),
  'an encrypted task is accepted');
select throws_ok(format($$ insert into public.events (household_id, title, starts_at, ends_at, location) values (%L, 'oh1.1.QUJD', now(), now(), 'Dubai Mall') $$, pg_temp.v('H')),
  '22023', null, 'a readable event location is rejected');
select throws_ok(format($$ insert into public.shopping_lists (household_id, name) values (%L, 'Groceries') $$, pg_temp.v('H')),
  '22023', null, 'a readable list name is rejected');
select throws_ok(format($$ insert into public.announcements (household_id, title, body) values (%L, 'oh1.1.QUJD', 'Trip on Friday') $$, pg_temp.v('H')),
  '22023', null, 'a readable announcement body is rejected');
select throws_ok(format($$ insert into public.library_items (household_id, title, body) values (%L, 'oh1.1.QUJD', 'Passport: X1234') $$, pg_temp.v('H')),
  '22023', null, 'a readable note is rejected');
select throws_ok(format($$ insert into public.meal_plans (household_id, day, slot, recipe_id) values (%L, current_date, 'dinner', 'dal_tadka') $$, pg_temp.v('H')),
  '22023', null, 'a readable meal choice is rejected');
insert into ctx values ('C', public.household_conversation(pg_temp.v('H'))::text);
select throws_ok(format($$ insert into public.messages (conversation_id, body) values (%L, 'see you at 7') $$, pg_temp.v('C')),
  '22023', null, 'a readable chat message is rejected');
select lives_ok(format($$ insert into public.messages (conversation_id, body) values (%L, 'oh1.3.c2VlIHlvdQ==') $$, pg_temp.v('C')),
  'an encrypted chat message is accepted');

-- Changing only other columns of an older row still works (existing data is
-- locked by the phones over time).
set local role postgres;
alter table public.tasks disable trigger tasks_sealed;
insert into public.tasks (household_id, title, created_by) values (pg_temp.v('H'), 'Old readable task', '90000000-0000-0000-0000-00000000000a');
alter table public.tasks enable trigger tasks_sealed;
select pg_temp.login('90000000-0000-0000-0000-00000000000a');
select lives_ok($$ update public.tasks set priority = 'high' where title = 'Old readable task' $$, 'an older row can still be edited');
select lives_ok($$ update public.tasks set title = 'oh1.1.bG9ja2Vk' where title = 'Old readable task' $$, 'and locked');

-- No content in activity, notifications or pushes --------------------------
select is((select count(*)::int from public.activity where household_id = pg_temp.v('H') and summary like '%oh1.%'), 0,
  'the activity feed never quotes content');
select is((select summary from public.activity where household_id = pg_temp.v('H') and entity_type = 'task' limit 1), 'added a task',
  'activity says what happened, not what was written');

-- Keys ------------------------------------------------------------------
select lives_ok(format($$ insert into public.user_keys (public_key, backup) values (%L, 'QkFDS1VQ') $$, pg_temp.pk('A')), 'a person registers their public key');
select throws_ok($$ insert into public.user_keys (public_key) values ('not a key') $$, '23514', null, 'malformed keys are rejected');
select lives_ok(format($$ insert into public.household_key_versions (household_id, version) values (%L, 1) $$, pg_temp.v('H')), 'first family key version');
select throws_ok(format($$ insert into public.household_key_versions (household_id, version) values (%L, 5) $$, pg_temp.v('H')),
  '23505', null, 'versions go up one at a time');
select lives_ok(format($$ insert into public.household_keys (household_id, version, user_id, wrapped) values (%L, 1, auth.uid(), 'V1JBUFBFRA==') $$, pg_temp.v('H')),
  'the creator stores their own wrapped copy');

select pg_temp.login('90000000-0000-0000-0000-00000000000b');
select public.accept_invitation((select v from ctx where k = 'code'));
insert into public.user_keys (public_key) values (pg_temp.pk('B'));
select is((select count(*)::int from public.household_keys), 0, 'a new member has no copy until someone shares it');
select throws_ok(format($$ insert into public.household_keys (household_id, version, user_id, wrapped) values (%L, 1, auth.uid(), 'RkFLRQ==') $$, pg_temp.v('H')),
  '42501', null, 'you cannot give yourself a key you don''t hold');
select throws_ok($$ select backup from public.user_keys $$, '42501', null, 'key backups can''t be read directly');
select pg_temp.login('90000000-0000-0000-0000-00000000000a');
select is((select array_agg(user_id)::text from public.members_missing_key(pg_temp.v('H'))), '{90000000-0000-0000-0000-00000000000b}',
  'phones can see who still needs the family key');
select lives_ok(format($$ insert into public.household_keys (household_id, version, user_id, wrapped) values (%L, 1, '90000000-0000-0000-0000-00000000000b', 'Rk9SVEVFTg==') $$, pg_temp.v('H')),
  'a holder shares the key with a member');

select pg_temp.login('90000000-0000-0000-0000-00000000000c');
select throws_ok(format($$ insert into public.household_key_versions (household_id, version) values (%L, 2) $$, pg_temp.v('H')),
  '42501', null, 'outsiders cannot add key versions');
select is((select count(*)::int from public.user_keys), 0, 'outsiders cannot see anyone''s public key');

-- Getting in with the secret words ----------------------------------------
select pg_temp.login('90000000-0000-0000-0000-00000000000a');
select lives_ok(format($$ insert into public.household_key_locks (household_id, version, locked) values (%L, 1, 'TE9DS0VE') $$, pg_temp.v('H')),
  'a key holder saves the family keys locked with the secret words');
select pg_temp.login('90000000-0000-0000-0000-00000000000b');
delete from public.household_keys where user_id = auth.uid();
select lives_ok(format($$ insert into public.household_keys (household_id, version, user_id, wrapped) values (%L, 1, auth.uid(), 'Sk9JTkVE') $$, pg_temp.v('H')),
  'a member who unlocked them saves their own copy without waiting for anyone');
select pg_temp.login('90000000-0000-0000-0000-00000000000c');
select is((select count(*)::int from public.household_key_locks), 0, 'outsiders cannot see the locked keys');

select pg_temp.login('90000000-0000-0000-0000-00000000000a');
-- Someone leaving flags the household for a fresh key.
select pg_temp.login('90000000-0000-0000-0000-00000000000a');
select public.remove_member(pg_temp.v('H'), '90000000-0000-0000-0000-00000000000b');
select is((select key_rotation_needed from public.households where id = pg_temp.v('H')), true, 'removing a member asks for a new key');
insert into public.household_key_versions (household_id, version) values (pg_temp.v('H'), 2);
select is((select key_rotation_needed from public.households where id = pg_temp.v('H')), false, 'a new version clears the flag');

select * from finish();
rollback;
