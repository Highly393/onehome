-- People who leave, repeating tasks, leftover files and limits.
begin;
create extension if not exists pgtap with schema extensions;
select plan(28);

insert into auth.users (id, email, raw_user_meta_data, aud, role) values
  ('c3000000-0000-0000-0000-00000000000a', 't1@test.dev', '{"display_name":"Owner"}', 'authenticated', 'authenticated'),
  ('c3000000-0000-0000-0000-00000000000b', 't2@test.dev', '{"display_name":"Adult"}', 'authenticated', 'authenticated'),
  ('c3000000-0000-0000-0000-00000000000c', 't3@test.dev', '{"display_name":"Child"}', 'authenticated', 'authenticated');

create function pg_temp.login(p uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;
create temp table ctx (k text primary key, v text) on commit drop;
grant all on ctx to authenticated;
create function pg_temp.v(p text) returns uuid language sql as $$ select v::uuid from ctx where k = p $$;

select pg_temp.login('c3000000-0000-0000-0000-00000000000a');
insert into ctx values ('H', public.create_household('Tidy family')::text);
insert into ctx select 'adult', code from public.create_invitation(pg_temp.v('H'), 'adult');
insert into ctx select 'child', code from public.create_invitation(pg_temp.v('H'), 'child');
select pg_temp.login('c3000000-0000-0000-0000-00000000000b');
select public.accept_invitation((select v from ctx where k = 'adult'));
select pg_temp.login('c3000000-0000-0000-0000-00000000000c');
select public.accept_invitation((select v from ctx where k = 'child'));

-- Repeating tasks
select pg_temp.login('c3000000-0000-0000-0000-00000000000a');
insert into ctx values ('daily', gen_random_uuid()), ('kid', gen_random_uuid()), ('theirs', gen_random_uuid());
insert into public.tasks (id, household_id, title, recurrence, assignee_id) values
  (pg_temp.v('daily'), pg_temp.v('H'), 'oh1.1.V2F0ZXIgcGxhbnRz', 'daily', 'c3000000-0000-0000-0000-00000000000b');
insert into public.tasks (id, household_id, title, assignee_id) values
  (pg_temp.v('kid'), pg_temp.v('H'), 'oh1.1.VGlkeSByb29t', 'c3000000-0000-0000-0000-00000000000c');
update public.tasks set status = 'done' where id = pg_temp.v('daily');
select is((select count(*)::int from public.tasks where title = 'oh1.1.V2F0ZXIgcGxhbnRz'), 2, 'finishing a repeating task adds the next one');
update public.tasks set status = 'open' where id = pg_temp.v('daily');
update public.tasks set status = 'done' where id = pg_temp.v('daily');
select is((select count(*)::int from public.tasks where title = 'oh1.1.V2F0ZXIgcGxhbnRz'), 2, 'finishing it a second time adds no other copy');
update public.tasks set status = 'done' where title = 'oh1.1.V2F0ZXIgcGxhbnRz' and status = 'open';
select is((select count(*)::int from public.tasks where title = 'oh1.1.V2F0ZXIgcGxhbnRz'), 3, 'the next one repeats too');

-- What the adult made before leaving
select pg_temp.login('c3000000-0000-0000-0000-00000000000b');
insert into public.tasks (id, household_id, title) values (pg_temp.v('theirs'), pg_temp.v('H'), 'oh1.1.QWR1bHQgdGFzaw==');
insert into public.events (household_id, title, starts_at, ends_at) values (pg_temp.v('H'), 'oh1.1.RGlubmVy', now(), now() + interval '1 hour');
insert into public.library_items (household_id, kind, title) values (pg_temp.v('H'), 'note', 'oh1.1.V2lmaQ==');
insert into public.shopping_lists (household_id, name) values (pg_temp.v('H'), 'oh1.1.U2hvcA==');
insert into public.reminders (household_id, title, remind_at, scope) values (pg_temp.v('H'), 'oh1.1.Qmlucw==', now() + interval '1 day', 'household');
insert into ctx values ('C', public.household_conversation(pg_temp.v('H'))::text);
insert into public.messages (conversation_id, sender_id, body) values (pg_temp.v('C'), 'c3000000-0000-0000-0000-00000000000b', 'oh1.1.SGVsbG8=');
select throws_ok($$ insert into public.messages (conversation_id, sender_id, body, created_at) values (pg_temp.v('C'), 'c3000000-0000-0000-0000-00000000000b', 'oh1.1.T2xk', now() - interval '1 year') $$,
  '42501', null, 'the server sets the time of a message');
delete from public.tasks where id = pg_temp.v('theirs');
select is((select count(*)::int from public.tasks where id = pg_temp.v('theirs')), 0, 'a member can delete their own task');
insert into public.tasks (id, household_id, title) values (pg_temp.v('theirs'), pg_temp.v('H'), 'oh1.1.QWR1bHQgdGFzaw==');

-- Leaving
select pg_temp.login('c3000000-0000-0000-0000-00000000000c');
select lives_ok($$ select public.remove_member(pg_temp.v('H'), 'c3000000-0000-0000-0000-00000000000c') $$, 'a child with a task can leave');
select pg_temp.login('c3000000-0000-0000-0000-00000000000b');
select lives_ok($$ select public.remove_member(pg_temp.v('H'), 'c3000000-0000-0000-0000-00000000000b') $$, 'an adult with a repeating task can leave');
delete from public.tasks;
delete from public.events;
delete from public.library_items;
delete from public.shopping_lists;
delete from public.reminders;
delete from public.messages;
reset role;
select is((select count(*)::int from public.notifications where household_id = pg_temp.v('H') and user_id <> 'c3000000-0000-0000-0000-00000000000a'), 0, 'their notifications go with them');
select is((select count(*)::int from public.tasks where household_id = pg_temp.v('H') and status = 'open' and assignee_id is not null), 0, 'their open tasks are unassigned');
select is((select assignee_id from public.tasks where id = pg_temp.v('daily')), 'c3000000-0000-0000-0000-00000000000b'::uuid, 'finished tasks still say who did them');
select is((select count(*)::int from public.tasks where id = pg_temp.v('theirs')), 1, 'after leaving they can no longer delete tasks');
select is((select count(*)::int from public.events where household_id = pg_temp.v('H')), 1, 'or events');
select is((select count(*)::int from public.library_items where household_id = pg_temp.v('H')), 1, 'or library items');
select is((select count(*)::int from public.shopping_lists where household_id = pg_temp.v('H')), 1, 'or lists');
select is((select count(*)::int from public.reminders where household_id = pg_temp.v('H')), 1, 'or household reminders');
select is((select count(*)::int from public.messages where conversation_id = pg_temp.v('C')), 1, 'or messages');
select pg_temp.login('c3000000-0000-0000-0000-00000000000a');
select lives_ok($$ update public.tasks set title = 'oh1.1.V2F0ZXIgdGhlIHBsYW50cw==', status = 'open' where id = pg_temp.v('daily') $$, 'a task done by somebody who left can still be edited');

-- Links
select throws_ok($$ insert into public.library_items (household_id, kind, title, url) values (pg_temp.v('H'), 'link', 'oh1.1.T2Rk', 'tel:123') $$, '22023', null, 'a readable link is refused');
select lives_ok($$ insert into public.library_items (household_id, kind, title, url) values (pg_temp.v('H'), 'link', 'oh1.1.U2Nob29s', 'oh1.1.aHR0cHM6Ly9zY2hvb2wuZXhhbXBsZQ==') $$, 'web addresses work');

-- Helpers
select ok(not has_function_privilege('authenticated', 'private.send_push(uuid[],text,text,jsonb)', 'execute'), 'apps cannot call the push helper');
select ok(not has_function_privilege('authenticated', 'private.notify(uuid,uuid,text,text,text,text)', 'execute'), 'or the notification helper');

-- Files of a deleted household
reset role;
insert into storage.objects (bucket_id, name, owner_id, metadata) values
  ('chat-media', pg_temp.v('C') || '/a.bin', 'c3000000-0000-0000-0000-00000000000b', '{"size": 10}'),
  ('family-memories', pg_temp.v('H') || '/m/b.bin', 'c3000000-0000-0000-0000-00000000000b', '{"size": 10}'),
  ('chat-media', gen_random_uuid() || '/other.bin', 'c3000000-0000-0000-0000-00000000000b', '{"size": 2147483648}');
select pg_temp.login('c3000000-0000-0000-0000-00000000000b');
select ok(not private.may_upload(), 'uploads stop at 2 GB per person');
select pg_temp.login('c3000000-0000-0000-0000-00000000000a');
select ok(private.may_upload(), 'which does not affect anybody else');
select is_empty($$ select * from public.my_leftover_files() $$, 'nothing is left over while the household exists');
delete from public.households where id = pg_temp.v('H');
select is((select count(*)::int from public.my_leftover_files()), 2, 'deleting it lists its files');
select is((select count(*)::int from storage.objects), 2, 'the person who deleted it can reach only those files');
select pg_temp.login('c3000000-0000-0000-0000-00000000000b');
select is_empty($$ select * from public.my_leftover_files() $$, 'nobody else gets the list');
reset role;
select set_config('storage.allow_delete_query', 'true', true);
delete from storage.objects where bucket_id = 'chat-media' and name = pg_temp.v('C') || '/a.bin';
select pg_temp.login('c3000000-0000-0000-0000-00000000000a');
select is((select count(*)::int from public.my_leftover_files()), 1, 'removed files drop off the list');

select * from finish();
rollback;
