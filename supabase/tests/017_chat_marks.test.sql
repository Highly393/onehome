-- Reactions, poll votes and pins: who may add, see and remove them.
begin;
create extension if not exists pgtap with schema extensions;
alter table public.messages disable trigger messages_sealed;
select plan(11);

insert into auth.users (id, email, raw_user_meta_data, aud, role) values
  ('a7000000-0000-0000-0000-00000000000a', 'k1@test.dev', '{"display_name":"Mum"}', 'authenticated', 'authenticated'),
  ('a7000000-0000-0000-0000-00000000000b', 'k2@test.dev', '{"display_name":"Dad"}', 'authenticated', 'authenticated'),
  ('a7000000-0000-0000-0000-00000000000d', 'k4@test.dev', '{"display_name":"Outsider"}', 'authenticated', 'authenticated');

create function pg_temp.login(p uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;
create temp table ctx (k text primary key, v text) on commit drop;
grant all on ctx to authenticated;
create function pg_temp.v(p text) returns uuid language sql as $$ select v::uuid from ctx where k = p $$;
-- Shaped like ciphertext, which is all the server can check.
create function pg_temp.sealed() returns text language sql as $$ select 'oh1.1.' || repeat('A', 60) $$;

select pg_temp.login('a7000000-0000-0000-0000-00000000000a');
insert into ctx values ('H', public.create_household('Marks family')::text);
insert into ctx select 'i1', code from public.create_invitation(pg_temp.v('H'), 'admin');
insert into ctx values ('C', public.household_conversation(pg_temp.v('H'))::text);
insert into public.messages (id, conversation_id, body) values ('a7000000-0000-0000-0000-0000000000f1', pg_temp.v('C'), 'Dinner?');
select pg_temp.login('a7000000-0000-0000-0000-00000000000b');
select public.accept_invitation((select v from ctx where k = 'i1'));

select lives_ok($$ insert into public.message_marks (message_id, conversation_id, kind, value)
  values ('a7000000-0000-0000-0000-0000000000f1', pg_temp.v('C'), 'reaction', pg_temp.sealed()) $$, 'a member reacts');
select throws_ok($$ insert into public.message_marks (message_id, conversation_id, kind, value)
  values ('a7000000-0000-0000-0000-0000000000f1', pg_temp.v('C'), 'vote', '1') $$, '22023', null, 'readable values are refused');
select throws_ok($$ insert into public.message_marks (message_id, conversation_id, user_id, kind, value)
  values ('a7000000-0000-0000-0000-0000000000f1', pg_temp.v('C'), 'a7000000-0000-0000-0000-00000000000a', 'vote', pg_temp.sealed()) $$,
  '42501', null, 'nobody can mark in someone else''s name');
select lives_ok($$ insert into public.message_marks (message_id, conversation_id, kind, value)
  values ('a7000000-0000-0000-0000-0000000000f1', pg_temp.v('C'), 'pin', pg_temp.sealed()) $$, 'a member pins');

select pg_temp.login('a7000000-0000-0000-0000-00000000000a');
select is((select count(*)::int from public.message_marks), 2, 'others in the chat see the marks');
select throws_ok($$ insert into public.message_marks (message_id, conversation_id, kind, value)
  values ('a7000000-0000-0000-0000-0000000000f1', pg_temp.v('C'), 'pin', pg_temp.sealed()) $$, '23505', null, 'a message is pinned once');
delete from public.message_marks where kind = 'reaction';
select is((select count(*)::int from public.message_marks where kind = 'reaction'), 1, 'someone else''s reaction stays');
delete from public.message_marks where kind = 'pin';
select is((select count(*)::int from public.message_marks where kind = 'pin'), 0, 'anyone in the chat can unpin');

select pg_temp.login('a7000000-0000-0000-0000-00000000000d');
select is((select count(*)::int from public.message_marks), 0, 'outsiders see nothing');
select throws_ok($$ insert into public.message_marks (message_id, conversation_id, kind, value)
  values ('a7000000-0000-0000-0000-0000000000f1', pg_temp.v('C'), 'reaction', pg_temp.sealed()) $$, '42501', null, 'outsiders cannot react');

select pg_temp.login('a7000000-0000-0000-0000-00000000000a');
delete from public.messages where id = 'a7000000-0000-0000-0000-0000000000f1';
select is((select count(*)::int from public.message_marks), 0, 'marks go with their message');

select * from finish();
rollback;
