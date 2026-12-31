-- Rate limits, account deletion and data export.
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
select plan(14);

insert into auth.users (id, email, raw_user_meta_data, aud, role) values
  ('30000000-0000-0000-0000-00000000000a', 'h1@test.dev', '{"display_name":"Owner"}', 'authenticated', 'authenticated'),
  ('30000000-0000-0000-0000-00000000000b', 'h2@test.dev', '{"display_name":"Teen"}', 'authenticated', 'authenticated'),
  ('30000000-0000-0000-0000-00000000000c', 'h3@test.dev', '{"display_name":"Solo"}', 'authenticated', 'authenticated'),
  ('30000000-0000-0000-0000-00000000000d', 'h4@test.dev', '{"display_name":"Guesser"}', 'authenticated', 'authenticated');

create function pg_temp.login(p uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;
create temp table ctx (k text primary key, v text) on commit drop;
grant all on ctx to authenticated;
create function pg_temp.v(p text) returns uuid language sql as $$ select v::uuid from ctx where k = p $$;

select pg_temp.login('30000000-0000-0000-0000-00000000000a');
insert into ctx values ('H', public.create_household('Hardening family')::text);
insert into ctx select 'code', code from public.create_invitation(pg_temp.v('H'), 'teen');
select pg_temp.login('30000000-0000-0000-0000-00000000000b');
select public.accept_invitation((select v from ctx where k = 'code'));

-- Message flood is throttled at 60 per minute.
select pg_temp.login('30000000-0000-0000-0000-00000000000a');
insert into ctx values ('C', public.household_conversation(pg_temp.v('H'))::text);
select lives_ok($$ insert into public.messages (conversation_id, body) select pg_temp.v('C'), 'msg ' || g from generate_series(1, 60) g $$,
  '60 messages in a minute are allowed');
select throws_ok($$ insert into public.messages (conversation_id, body) values (pg_temp.v('C'), 'one too many') $$,
  'P0429', null, '61st message in a minute is rejected');
select pg_temp.login('30000000-0000-0000-0000-00000000000b');
select lives_ok($$ insert into public.messages (conversation_id, body) values (pg_temp.v('C'), 'teen still can post') $$,
  'limits are per person');

-- Invite code guessing is throttled.
select pg_temp.login('30000000-0000-0000-0000-00000000000d');
select lives_ok($$ select count(*) from generate_series(1, 20) g, lateral public.preview_invitation('AAAAAAAAAAA' || g) $$, '20 lookups allowed');
select throws_ok($$ select * from public.preview_invitation('ZZZZZZZZZZZZ') $$, 'P0429', null, 'further code lookups are throttled');
select throws_ok($$ select public.accept_invitation('ZZZZZZZZZZZZ') $$, 'P0429', null, 'accept shares the guessing limit');
select throws_ok($$ select count(*) from private.rate_events $$, '42501', null, 'rate events table is not readable by clients');

-- Data export returns only the caller's data.
select pg_temp.login('30000000-0000-0000-0000-00000000000b');
select is((public.export_my_data() -> 'profile' ->> 'display_name'), 'Teen', 'export includes own profile');
select is(jsonb_array_length(public.export_my_data() -> 'messages_sent'), 1, 'export includes only own messages');

-- Owner with other members cannot delete their account.
select pg_temp.login('30000000-0000-0000-0000-00000000000a');
select throws_ok($$ select public.delete_account() $$, 'P0001', null, 'owner must transfer ownership first');

-- Member deletes account: membership and messages go, household stays.
select pg_temp.login('30000000-0000-0000-0000-00000000000b');
select lives_ok($$ select public.delete_account() $$, 'member can delete their account');
reset role;
select is((select count(*)::int from auth.users where id = '30000000-0000-0000-0000-00000000000b'), 0, 'auth user removed');
select is((select count(*)::int from public.messages where body = 'teen still can post'), 0, 'their messages are removed');

-- Sole owner deletes account: their household goes with them.
select pg_temp.login('30000000-0000-0000-0000-00000000000c');
insert into ctx values ('S', public.create_household('Solo home')::text);
select public.delete_account();
reset role;
select is((select count(*)::int from public.households where id = pg_temp.v('S')), 0, 'sole-owner household deleted');

select * from finish();
rollback;
