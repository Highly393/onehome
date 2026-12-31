-- Account deletion, old invitation codes, export after leaving and notification floods.
begin;
create extension if not exists pgtap with schema extensions;
select plan(10);

insert into auth.users (id, email, raw_user_meta_data, aud, role) values
  ('c3300000-0000-0000-0000-00000000000a', 'r1@test.dev', '{"display_name":"Owner"}', 'authenticated', 'authenticated'),
  ('c3300000-0000-0000-0000-00000000000b', 'r2@test.dev', '{"display_name":"Admin"}', 'authenticated', 'authenticated'),
  ('c3300000-0000-0000-0000-00000000000c', 'r3@test.dev', '{"display_name":"Child"}', 'authenticated', 'authenticated');

create function pg_temp.login(p uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;
create temp table ctx (k text primary key, v text) on commit drop;
grant all on ctx to authenticated;
create function pg_temp.v(p text) returns uuid language sql as $$ select v::uuid from ctx where k = p $$;

select pg_temp.login('c3300000-0000-0000-0000-00000000000a');
insert into ctx values ('H', public.create_household('Release family')::text);
insert into ctx select 'admin', code from public.create_invitation(pg_temp.v('H'), 'admin');
insert into ctx select 'child', code from public.create_invitation(pg_temp.v('H'), 'child');
select pg_temp.login('c3300000-0000-0000-0000-00000000000b');
select public.accept_invitation((select v from ctx where k = 'admin'));
insert into ctx select 'kept', code from public.create_invitation(pg_temp.v('H'), 'adult');
insert into public.announcements (household_id, title, body) values (pg_temp.v('H'), 'oh1.1.SGVsbG8=', 'oh1.1.RGlubmVy');
insert into public.tasks (household_id, title) values (pg_temp.v('H'), 'oh1.1.QWRtaW4=');

select pg_temp.login('c3300000-0000-0000-0000-00000000000c');
select public.accept_invitation((select v from ctx where k = 'child'));
select pg_temp.login('c3300000-0000-0000-0000-00000000000a');
insert into ctx values ('T', gen_random_uuid());
insert into public.tasks (id, household_id, title, assignee_id) values
  (pg_temp.v('T'), pg_temp.v('H'), 'oh1.1.VGlkeQ==', 'c3300000-0000-0000-0000-00000000000c');
select pg_temp.login('c3300000-0000-0000-0000-00000000000c');
update public.tasks set status = 'done' where id = pg_temp.v('T');
update public.tasks set status = 'open' where id = pg_temp.v('T');
update public.tasks set status = 'done' where id = pg_temp.v('T');
select pg_temp.login('c3300000-0000-0000-0000-00000000000a');
select is((select count(*)::int from public.notifications where link = '/task/' || pg_temp.v('T') and title = 'Task completed'), 1,
  'ticking a task again does not notify again');

-- Remove the admin
select public.remove_member(pg_temp.v('H'), 'c3300000-0000-0000-0000-00000000000b');
select pg_temp.login('c3300000-0000-0000-0000-00000000000b');
select throws_ok($$ select public.accept_invitation((select v from ctx where k = 'kept')) $$, 'P0002', null,
  'a removed admin cannot come back with their own code');
select is(jsonb_array_length(public.export_my_data() -> 'tasks_created_or_assigned'), 0, 'no household tasks after leaving');
select is(jsonb_array_length(public.export_my_data() -> 'announcements'), 0, 'no household announcements after leaving');
select throws_ok($$ select public.update_member(pg_temp.v('H'), 'c3300000-0000-0000-0000-00000000000c', 'child') $$, 'P0002', null,
  'an outsider cannot probe membership');

-- Demotion
select pg_temp.login('c3300000-0000-0000-0000-00000000000a');
insert into ctx select 'again', code from public.create_invitation(pg_temp.v('H'), 'admin');
select pg_temp.login('c3300000-0000-0000-0000-00000000000b');
select public.accept_invitation((select v from ctx where k = 'again'));
insert into ctx select 'demoted', code from public.create_invitation(pg_temp.v('H'), 'adult');
insert into public.announcements (household_id, title, body) values (pg_temp.v('H'), 'oh1.1.QWdhaW4=', 'oh1.1.SGk=');
select pg_temp.login('c3300000-0000-0000-0000-00000000000a');
select public.update_member(pg_temp.v('H'), 'c3300000-0000-0000-0000-00000000000b', 'adult');
select is((select count(*)::int from public.household_invitations where created_by = 'c3300000-0000-0000-0000-00000000000b' and accepted_at is null and revoked_at is null), 0,
  'demoting an admin revokes their codes');

-- Delete an account that posted an announcement
select pg_temp.login('c3300000-0000-0000-0000-00000000000b');
select lives_ok($$ select public.delete_account() $$, 'an announcement author can delete their account');
select pg_temp.login('c3300000-0000-0000-0000-00000000000a');
select is((select count(*)::int from public.announcements where household_id = pg_temp.v('H') and author_id is null), 2,
  'their announcements stay, without an author');
-- Repeating chores
insert into public.tasks (id, household_id, title, recurrence, due_at) values
  ('c3300000-0000-0000-0000-0000000000f1', pg_temp.v('H'), 'oh1.1.UmVwZWF0', 'daily', now() - interval '5 days');
update public.tasks set status = 'done' where id = 'c3300000-0000-0000-0000-0000000000f1';
select ok((select due_at > now() from public.tasks where title = 'oh1.1.UmVwZWF0' and status = 'open'), 'a late chore moves to the future');
update public.tasks set status = 'open' where id = 'c3300000-0000-0000-0000-0000000000f1';
select is((select count(*)::int from public.tasks where title = 'oh1.1.UmVwZWF0'), 1, 'unticking takes the next copy away');
select * from finish();
rollback;
