-- Messaging and library isolation.
begin;
-- These tests cover access rules, not encryption (see 009), so they write
-- readable fixtures; the ciphertext checks are switched off for this transaction.
alter table public.events disable trigger events_sealed;
alter table public.tasks disable trigger tasks_sealed;
alter table public.shopping_lists disable trigger shopping_lists_sealed;
alter table public.shopping_items disable trigger shopping_items_sealed;
alter table public.reminders disable trigger reminders_sealed;
alter table public.announcements disable trigger announcements_sealed;
alter table public.messages disable trigger messages_sealed;
alter table public.library_items disable trigger library_items_sealed;
alter table public.meal_plans disable trigger meal_plans_sealed;
create extension if not exists pgtap with schema extensions;
select plan(17);

insert into auth.users (id, email, raw_user_meta_data, aud, role) values
  ('20000000-0000-0000-0000-00000000000a', 'm1@test.dev', '{"display_name":"Mum"}', 'authenticated', 'authenticated'),
  ('20000000-0000-0000-0000-00000000000b', 'm2@test.dev', '{"display_name":"Son"}', 'authenticated', 'authenticated'),
  ('20000000-0000-0000-0000-00000000000c', 'm3@test.dev', '{"display_name":"Dad"}', 'authenticated', 'authenticated'),
  ('20000000-0000-0000-0000-00000000000d', 'm4@test.dev', '{"display_name":"Outsider"}', 'authenticated', 'authenticated');

create function pg_temp.login(p uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;
create temp table ctx (k text primary key, v text) on commit drop;
grant all on ctx to authenticated;
create function pg_temp.v(p text) returns uuid language sql as $$ select v::uuid from ctx where k = p $$;

select pg_temp.login('20000000-0000-0000-0000-00000000000a');
insert into ctx values ('H', public.create_household('Chat family')::text);
insert into ctx select 'c1', code from public.create_invitation(pg_temp.v('H'), 'child');
insert into ctx select 'c2', code from public.create_invitation(pg_temp.v('H'), 'adult');
select pg_temp.login('20000000-0000-0000-0000-00000000000b');
select public.accept_invitation((select v from ctx where k = 'c1'));
select pg_temp.login('20000000-0000-0000-0000-00000000000c');
select public.accept_invitation((select v from ctx where k = 'c2'));

-- Household conversation
select pg_temp.login('20000000-0000-0000-0000-00000000000a');
insert into ctx values ('HC', public.household_conversation(pg_temp.v('H'))::text);
select is(public.household_conversation(pg_temp.v('H')), pg_temp.v('HC'), 'household conversation is a singleton');
select lives_ok($$ insert into public.messages (conversation_id, body) values (pg_temp.v('HC'), 'Dinner at 7') $$, 'member posts to household chat');

select pg_temp.login('20000000-0000-0000-0000-00000000000b');
select is((select count(*)::int from public.messages where conversation_id = pg_temp.v('HC')), 1, 'other member reads household chat');
select throws_ok($$ insert into public.messages (conversation_id, body, sender_id) values (pg_temp.v('HC'), 'spoof', '20000000-0000-0000-0000-00000000000a') $$,
  '42501', null, 'cannot send as someone else');

-- Direct conversation between Mum and Dad is invisible to Son.
select pg_temp.login('20000000-0000-0000-0000-00000000000a');
insert into ctx values ('DM', public.start_direct_conversation(pg_temp.v('H'), '20000000-0000-0000-0000-00000000000c')::text);
insert into public.messages (conversation_id, body) values (pg_temp.v('DM'), 'Birthday surprise plan');
select is(public.start_direct_conversation(pg_temp.v('H'), '20000000-0000-0000-0000-00000000000c'), pg_temp.v('DM'), 'direct conversation is reused');
select pg_temp.login('20000000-0000-0000-0000-00000000000c');
select is((select count(*)::int from public.messages where conversation_id = pg_temp.v('DM')), 1, 'participant reads direct message');
select pg_temp.login('20000000-0000-0000-0000-00000000000b');
select is((select count(*)::int from public.messages where conversation_id = pg_temp.v('DM')), 0, 'non-participant cannot read direct messages');
select throws_ok($$ insert into public.messages (conversation_id, body) values (pg_temp.v('DM'), 'hi') $$, '42501', null,
  'non-participant cannot post to direct conversation');

-- Outsider
select pg_temp.login('20000000-0000-0000-0000-00000000000d');
select is((select count(*)::int from public.messages), 0, 'outsider sees no messages');
select throws_ok($$ select public.start_direct_conversation(pg_temp.v('H'), '20000000-0000-0000-0000-00000000000a') $$, '42501', null,
  'outsider cannot start a conversation in the household');

-- Library: adults-only items hidden from children.
select pg_temp.login('20000000-0000-0000-0000-00000000000a');
insert into public.library_items (household_id, title, body, adults_only) values (pg_temp.v('H'), 'Passports', 'Numbers…', true);
insert into public.library_items (household_id, kind, title, url) values (pg_temp.v('H'), 'link', 'School portal', 'https://school.example');
select pg_temp.login('20000000-0000-0000-0000-00000000000b');
select is((select count(*)::int from public.library_items), 1, 'child only sees non-sensitive library items');
select pg_temp.login('20000000-0000-0000-0000-00000000000c');
select is((select count(*)::int from public.library_items), 2, 'adult sees all library items');

-- Read tracking
select pg_temp.login('20000000-0000-0000-0000-00000000000b');
select lives_ok($$ select public.mark_conversation_read(pg_temp.v('HC')) $$, 'member marks household chat read');
select isnt((select last_read_at from public.conversation_members
  where conversation_id = pg_temp.v('HC') and user_id = '20000000-0000-0000-0000-00000000000b'), null, 'read time recorded');
select throws_ok($$ select public.mark_conversation_read(pg_temp.v('DM')) $$, '42501', null,
  'non-participant cannot join a direct chat by marking it read');
select pg_temp.login('20000000-0000-0000-0000-00000000000d');
select throws_ok($$ select public.mark_conversation_read(pg_temp.v('HC')) $$, '42501', null, 'outsider cannot mark household chat read');
select pg_temp.login('20000000-0000-0000-0000-00000000000b');
select throws_ok($$ insert into public.library_items (household_id, title) values (pg_temp.v('H'), 'Child note') $$, '42501', null,
  'child cannot add library items');

select * from finish();
rollback;
