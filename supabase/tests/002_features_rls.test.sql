-- Calendar, tasks, lists, reminders, announcements, notifications:
-- cross-household isolation, role restrictions and connected triggers.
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
select plan(38);

insert into auth.users (id, email, raw_user_meta_data, aud, role) values
  ('10000000-0000-0000-0000-00000000000a', 'p1@test.dev', '{"display_name":"Parent"}', 'authenticated', 'authenticated'),
  ('10000000-0000-0000-0000-00000000000b', 'k1@test.dev', '{"display_name":"Kid"}', 'authenticated', 'authenticated'),
  ('10000000-0000-0000-0000-00000000000c', 't1@test.dev', '{"display_name":"Teen"}', 'authenticated', 'authenticated'),
  ('10000000-0000-0000-0000-00000000000d', 'x1@test.dev', '{"display_name":"Other family"}', 'authenticated', 'authenticated');

create function pg_temp.login(p uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;

create temp table ctx (k text primary key, v text) on commit drop;
grant all on ctx to authenticated;
create function pg_temp.v(p text) returns uuid language sql as $$ select v::uuid from ctx where k = p $$;

-- Setup: household A (parent, kid as child, teen) and household B (other family).
select pg_temp.login('10000000-0000-0000-0000-00000000000a');
insert into ctx values ('A', public.create_household('Family A')::text);
insert into ctx select 'kcode', code from public.create_invitation(pg_temp.v('A'), 'child');
insert into ctx select 'tcode', code from public.create_invitation(pg_temp.v('A'), 'teen');
select pg_temp.login('10000000-0000-0000-0000-00000000000b');
select public.accept_invitation((select v from ctx where k = 'kcode'));
select pg_temp.login('10000000-0000-0000-0000-00000000000c');
select public.accept_invitation((select v from ctx where k = 'tcode'));
select pg_temp.login('10000000-0000-0000-0000-00000000000d');
insert into ctx values ('B', public.create_household('Family B')::text);

-- Events ---------------------------------------------------------------------
select pg_temp.login('10000000-0000-0000-0000-00000000000a');
with ins as (insert into public.events (household_id, title, starts_at, ends_at, category)
values (pg_temp.v('A'), 'Dentist', now() + interval '1 day', now() + interval '1 day 1 hour', 'appointment') returning id)
insert into ctx select 'ev', id::text from ins;
select lives_ok($$ insert into public.event_members (event_id, user_id) values (pg_temp.v('ev'), '10000000-0000-0000-0000-00000000000b') $$,
  'parent adds kid to event');
select throws_ok($$ insert into public.event_members (event_id, user_id) values (pg_temp.v('ev'), '10000000-0000-0000-0000-00000000000d') $$,
  '23514', null, 'cannot add a non-member to an event');
select throws_ok($$ insert into public.events (household_id, title, starts_at, ends_at)
  values (pg_temp.v('A'), 'Backwards', now(), now() - interval '1 hour') $$, '23514', null, 'end before start is rejected');
select throws_ok($$ insert into public.events (household_id, title, starts_at, ends_at)
  values (pg_temp.v('B'), 'Intrude', now(), now()) $$, '42501', null, 'cannot create events in another household');
select lives_ok($$ update public.events set title = 'Dentist (moved)' where id = pg_temp.v('ev') $$, 'creator edits event');
select is((select title from public.events where id = pg_temp.v('ev')), 'Dentist (moved)', 'event edit persisted');

select pg_temp.login('10000000-0000-0000-0000-00000000000b');
select is((select count(*)::int from public.notifications where kind = 'event'), 1, 'kid notified about event');
select throws_ok($$ insert into public.events (household_id, title, starts_at, ends_at)
  values (pg_temp.v('A'), 'Kid party', now(), now()) $$, '42501', null, 'child cannot create events');
update public.events set title = 'hacked' where id = pg_temp.v('ev');
select pg_temp.login('10000000-0000-0000-0000-00000000000a');
select is((select title from public.events where id = pg_temp.v('ev')), 'Dentist (moved)', 'child cannot edit events');

select pg_temp.login('10000000-0000-0000-0000-00000000000d');
select is((select count(*)::int from public.events), 0, 'other household cannot read events');
delete from public.events where id = pg_temp.v('ev');
select pg_temp.login('10000000-0000-0000-0000-00000000000a');
select is((select count(*)::int from public.events where id = pg_temp.v('ev')), 1, 'other household cannot delete events');

-- Tasks ----------------------------------------------------------------------
with ins as (insert into public.tasks (household_id, title, assignee_id, due_at, recurrence, event_id)
values (pg_temp.v('A'), 'Brush teeth', '10000000-0000-0000-0000-00000000000b', now() - interval '1 hour', 'daily', pg_temp.v('ev')) returning id)
insert into ctx select 'task', id::text from ins;
select throws_ok($$ insert into public.tasks (household_id, title, assignee_id)
  values (pg_temp.v('A'), 'Bad', '10000000-0000-0000-0000-00000000000d') $$, '23514', null, 'cannot assign to non-member');
select is((public.household_dashboard(pg_temp.v('A')) ->> 'overdue_tasks')::int, 1, 'dashboard counts overdue task');

select pg_temp.login('10000000-0000-0000-0000-00000000000b');
select is((select count(*)::int from public.notifications where kind = 'task'), 1, 'assignee notified of task');
select throws_ok($$ update public.tasks set title = 'Skip teeth' where id = pg_temp.v('task') $$, '42501', null,
  'child cannot rename assigned task');
select throws_ok($$ insert into public.tasks (household_id, title) values (pg_temp.v('A'), 'Kid task') $$, '42501', null,
  'child cannot create tasks');
select lives_ok($$ update public.tasks set status = 'done' where id = pg_temp.v('task') $$, 'child completes own task');
select is((select completed_by from public.tasks where id = pg_temp.v('task')), '10000000-0000-0000-0000-00000000000b'::uuid,
  'completed_by set by server');
select is((select count(*)::int from public.tasks where title = 'Brush teeth' and status = 'open'), 1,
  'recurring task spawns next occurrence');
select throws_ok($$ update public.tasks set completed_by = '10000000-0000-0000-0000-00000000000a' where id = pg_temp.v('task') $$,
  '42501', null, 'completed_by is not client-writable');

select pg_temp.login('10000000-0000-0000-0000-00000000000c');
select throws_ok($$ insert into public.tasks (household_id, title, assignee_id)
  values (pg_temp.v('A'), 'Kid chores', '10000000-0000-0000-0000-00000000000b') $$, '42501', null, 'teen cannot assign to others');
select lives_ok($$ insert into public.tasks (household_id, title, assignee_id)
  values (pg_temp.v('A'), 'My homework', auth.uid()) $$, 'teen can self-assign');

select pg_temp.login('10000000-0000-0000-0000-00000000000a');
select is((select count(*)::int from public.activity where household_id = pg_temp.v('A') and verb = 'completed'), 1,
  'completion appears in activity feed');
select is((select count(*)::int from public.notifications where kind = 'task'), 1, 'creator notified of completion');

-- Lists ----------------------------------------------------------------------
with ins as (insert into public.shopping_lists (household_id, name) values (pg_temp.v('A'), 'Groceries') returning id)
insert into ctx select 'list', id::text from ins;
select pg_temp.login('10000000-0000-0000-0000-00000000000b');
select lives_ok($$ insert into public.shopping_items (list_id, household_id, name, quantity)
  values (pg_temp.v('list'), pg_temp.v('A'), 'Milk', '2') $$, 'child can add items');
select lives_ok($$ update public.shopping_items set is_done = true where name = 'Milk' $$, 'child can tick items');
select is((select done_by from public.shopping_items where name = 'Milk'), '10000000-0000-0000-0000-00000000000b'::uuid,
  'done_by set by server');
select throws_ok($$ insert into public.shopping_lists (household_id, name) values (pg_temp.v('A'), 'Toys') $$, '42501', null,
  'child cannot create lists');

select pg_temp.login('10000000-0000-0000-0000-00000000000d');
select is((select count(*)::int from public.shopping_items), 0, 'other household cannot read items');
select throws_ok($$ insert into public.shopping_items (list_id, household_id, name)
  values (pg_temp.v('list'), pg_temp.v('B'), 'Spoofed') $$, '42501', null,
  'cannot inject items into another household''s list (household_id derived from list)');

-- Reminders ------------------------------------------------------------------
select pg_temp.login('10000000-0000-0000-0000-00000000000a');
insert into public.reminders (household_id, title, remind_at) values (pg_temp.v('A'), 'Private note', now() + interval '1 hour');
insert into public.reminders (household_id, title, remind_at, scope) values (pg_temp.v('A'), 'Bins out', now() + interval '1 hour', 'household');
select pg_temp.login('10000000-0000-0000-0000-00000000000c');
select is((select count(*)::int from public.reminders), 1, 'personal reminders stay private');
select is((select count(*)::int from public.notifications where kind = 'reminder'), 1, 'household reminder notifies members');

-- Announcements --------------------------------------------------------------
select throws_ok($$ insert into public.announcements (household_id, title, body) values (pg_temp.v('A'), 'Hi', 'x') $$,
  '42501', null, 'teen cannot publish announcements');
select pg_temp.login('10000000-0000-0000-0000-00000000000a');
insert into public.announcements (household_id, title, body, is_important)
values (pg_temp.v('A'), 'Trip on Friday', 'Pack bags tonight', true);
select pg_temp.login('10000000-0000-0000-0000-00000000000b');
select is((select title from public.notifications where kind = 'announcement'), 'Important announcement',
  'members notified of important announcement');
select is((public.household_dashboard(pg_temp.v('A')) ->> 'unread_announcements')::int, 1, 'unread announcement counted');
insert into public.announcement_reads (announcement_id) select id from public.announcements;
select is((public.household_dashboard(pg_temp.v('A')) ->> 'unread_announcements')::int, 0, 'read receipt clears unread');

-- Notifications isolation ----------------------------------------------------
select throws_ok($$ insert into public.notifications (household_id, user_id, kind, title)
  values (pg_temp.v('A'), auth.uid(), 'task', 'fake') $$, '42501', null, 'clients cannot forge notifications');
select pg_temp.login('10000000-0000-0000-0000-00000000000d');
select throws_ok($$ select public.household_dashboard(pg_temp.v('A')) $$, '42501', null, 'dashboard RPC rejects non-members');

select * from finish();
rollback;
