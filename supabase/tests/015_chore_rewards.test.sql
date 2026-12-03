-- Chore rewards: points on tasks, a parent's OK, rewards and claims.
begin;
-- Task titles here are readable fixtures; encryption of tasks is covered in 009.
alter table public.tasks disable trigger tasks_sealed;
create extension if not exists pgtap with schema extensions;
select plan(36);

insert into auth.users (id, email, raw_user_meta_data, aud, role) values
  ('70000000-0000-0000-0000-00000000000a', 'r1@test.dev', '{"display_name":"Mum"}', 'authenticated', 'authenticated'),
  ('70000000-0000-0000-0000-00000000000b', 'r2@test.dev', '{"display_name":"Zara"}', 'authenticated', 'authenticated'),
  ('70000000-0000-0000-0000-00000000000c', 'r3@test.dev', '{"display_name":"Adam"}', 'authenticated', 'authenticated'),
  ('70000000-0000-0000-0000-00000000000d', 'r4@test.dev', '{"display_name":"Dad"}', 'authenticated', 'authenticated'),
  ('70000000-0000-0000-0000-00000000000e', 'r5@test.dev', '{"display_name":"Stranger"}', 'authenticated', 'authenticated');

create function pg_temp.login(p uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;
create temp table ctx (k text primary key, v text) on commit drop;
grant all on ctx to authenticated;
create function pg_temp.v(p text) returns uuid language sql as $$ select v::uuid from ctx where k = p $$;
create function pg_temp.bal(p uuid) returns text language sql as $$
  select balance || '/' || waiting from public.point_balances(pg_temp.v('H')) where user_id = p
$$;
create function pg_temp.entry(p_task text) returns bigint language sql as $$
  select id from public.point_entries where task_id = pg_temp.v(p_task)
$$;

-- Mum (owner) invites Zara (child), Adam (teen) and Dad (adult).
select pg_temp.login('70000000-0000-0000-0000-00000000000a');
insert into ctx values ('H', public.create_household('Reward family')::text);
insert into ctx select 'c_child', code from public.create_invitation(pg_temp.v('H'), 'child');
insert into ctx select 'c_teen', code from public.create_invitation(pg_temp.v('H'), 'teen');
insert into ctx select 'c_adult', code from public.create_invitation(pg_temp.v('H'), 'adult');
select pg_temp.login('70000000-0000-0000-0000-00000000000b');
select public.accept_invitation((select v from ctx where k = 'c_child'));
select pg_temp.login('70000000-0000-0000-0000-00000000000c');
select public.accept_invitation((select v from ctx where k = 'c_teen'));
select pg_temp.login('70000000-0000-0000-0000-00000000000d');
select public.accept_invitation((select v from ctx where k = 'c_adult'));

-- Points on tasks
select pg_temp.login('70000000-0000-0000-0000-00000000000c');
select throws_ok($$ insert into public.tasks (household_id, title, assignee_id, points)
  values (pg_temp.v('H'), 'Homework', auth.uid(), 50) $$, '42501', null, 'a teen cannot put points on their own task');
select lives_ok($$ insert into public.tasks (household_id, title, assignee_id)
  values (pg_temp.v('H'), 'Homework', auth.uid()) $$, 'a teen still adds their own tasks without points');

select pg_temp.login('70000000-0000-0000-0000-00000000000a');
with x as (insert into public.tasks (household_id, title, assignee_id, points)
  values (pg_temp.v('H'), 'Tidy room', '70000000-0000-0000-0000-00000000000b', 10) returning id)
  insert into ctx select 'T1', id::text from x;
with x as (insert into public.tasks (household_id, title, assignee_id, points)
  values (pg_temp.v('H'), 'Feed the cat', '70000000-0000-0000-0000-00000000000b', 5) returning id)
  insert into ctx select 'T2', id::text from x;
with x as (insert into public.tasks (household_id, title, assignee_id, points)
  values (pg_temp.v('H'), 'Lay the table', '70000000-0000-0000-0000-00000000000b', 4) returning id)
  insert into ctx select 'T3', id::text from x;
with x as (insert into public.tasks (household_id, title, assignee_id, points, due_at, recurrence)
  values (pg_temp.v('H'), 'Make bed', '70000000-0000-0000-0000-00000000000b', 3, now(), 'daily') returning id)
  insert into ctx select 'T4', id::text from x;
select pass('a parent puts points on a child''s chores');

select pg_temp.login('70000000-0000-0000-0000-00000000000b');
select throws_ok($$ update public.tasks set points = 1000 where id = pg_temp.v('T1') $$, '42501', null,
  'a child cannot change the points on a chore');

-- Earning waits for a parent's OK
update public.tasks set status = 'done' where id = pg_temp.v('T1');
select is(pg_temp.bal(auth.uid()), '0/10', 'a child''s finished chore waits for a parent''s OK');
update public.tasks set status = 'open' where id = pg_temp.v('T1');
update public.tasks set status = 'done' where id = pg_temp.v('T1');
select is((select count(*)::int from public.point_entries where task_id = pg_temp.v('T1')), 1, 'ticking twice still earns once');
select throws_ok($$ select public.review_chore(pg_temp.entry('T1'), true) $$, '42501', null, 'a child cannot approve chores');
select throws_ok($$ insert into public.point_entries (household_id, user_id, kind, amount, approved)
  values (pg_temp.v('H'), auth.uid(), 'bonus', 500, true) $$, '42501', null, 'nobody writes points directly');
select throws_ok($$ update public.point_entries set approved = true $$, '42501', null, 'nobody approves points directly');

update public.tasks set status = 'done' where id = pg_temp.v('T2');
update public.tasks set status = 'open' where id = pg_temp.v('T2');
select is(pg_temp.bal(auth.uid()), '0/10', 're-opening a chore takes its points back');

select pg_temp.login('70000000-0000-0000-0000-00000000000a');
select lives_ok($$ select public.review_chore(pg_temp.entry('T1'), true) $$, 'a parent approves the chore');
select is(pg_temp.bal('70000000-0000-0000-0000-00000000000b'), '10/0', 'approved points can be spent');
select throws_ok($$ select public.review_chore(pg_temp.entry('T1'), true) $$, 'P0001', null, 'a chore is approved only once');

update public.tasks set status = 'done' where id = pg_temp.v('T2');
select is(pg_temp.bal('70000000-0000-0000-0000-00000000000b'), '15/0', 'a chore ticked off by a parent counts at once');

select pg_temp.login('70000000-0000-0000-0000-00000000000b');
update public.tasks set status = 'done' where id = pg_temp.v('T3');
select pg_temp.login('70000000-0000-0000-0000-00000000000d');
select lives_ok($$ select public.review_chore(pg_temp.entry('T3'), false) $$, 'another adult sends a chore back');
select is((select status::text from public.tasks where id = pg_temp.v('T3')), 'open', 'a sent-back chore is open again');
select is(pg_temp.bal('70000000-0000-0000-0000-00000000000b'), '15/0', 'a sent-back chore earns nothing');

-- Recurring chores keep their points; the next copy waits to be done.
select pg_temp.login('70000000-0000-0000-0000-00000000000b');
update public.tasks set status = 'done' where id = pg_temp.v('T4');
select is((select points from public.tasks where title = 'Make bed' and status = 'open'), 3, 'the next copy of a recurring chore keeps its points');
select is(pg_temp.bal(auth.uid()), '15/3', 'only the finished copy earns');

-- Deleting a task drops its unapproved points
select pg_temp.login('70000000-0000-0000-0000-00000000000a');
delete from public.tasks where id = pg_temp.v('T4');
select is(pg_temp.bal('70000000-0000-0000-0000-00000000000b'), '15/0', 'deleting a chore removes points still waiting');

-- Rewards
select pg_temp.login('70000000-0000-0000-0000-00000000000b');
select throws_ok($$ insert into public.rewards (household_id, title, cost) values (pg_temp.v('H'), 'oh1.1.QUJD', 1) $$,
  '42501', null, 'a child cannot create rewards');
select pg_temp.login('70000000-0000-0000-0000-00000000000a');
select throws_ok($$ insert into public.rewards (household_id, title, cost) values (pg_temp.v('H'), 'Ice cream', 8) $$,
  '23514', null, 'reward titles must be encrypted');
with x as (insert into public.rewards (household_id, title, cost)
  values (pg_temp.v('H'), 'oh1.1.SWNlIGNyZWFt', 8) returning id)
  insert into ctx select 'R1', id::text from x;
with x as (insert into public.rewards (household_id, title, cost)
  values (pg_temp.v('H'), 'oh1.1.Qmlr', 500) returning id)
  insert into ctx select 'R2', id::text from x;

select pg_temp.login('70000000-0000-0000-0000-00000000000b');
select is((select count(*)::int from public.rewards), 2, 'the child sees the rewards');
select throws_ok($$ select public.claim_reward(pg_temp.v('R2')) $$, 'P0001', null, 'a child cannot claim more than they have');
insert into ctx values ('C1', public.claim_reward(pg_temp.v('R1'))::text);
select is(pg_temp.bal(auth.uid()), '7/0', 'claiming holds the points at once');
select throws_ok($$ select public.claim_reward(pg_temp.v('R1')) $$, 'P0001', null, 'held points cannot be spent twice');
select lives_ok($$ select public.settle_claim(pg_temp.v('C1'), 'cancel') $$, 'a child can cancel a waiting claim');
select is(pg_temp.bal(auth.uid()), '15/0', 'cancelling gives the points back');

insert into ctx values ('C2', public.claim_reward(pg_temp.v('R1'))::text);
select throws_ok($$ select public.settle_claim(pg_temp.v('C2'), 'give') $$, '42501', null, 'a child cannot hand out their own reward');
select pg_temp.login('70000000-0000-0000-0000-00000000000a');
select lives_ok($$ select public.settle_claim(pg_temp.v('C2'), 'give') $$, 'a parent hands the reward over');
select is(pg_temp.bal('70000000-0000-0000-0000-00000000000b'), '7/0', 'a given reward stays spent');

-- Bonus points
select throws_ok($$ select public.give_points(pg_temp.v('H'), auth.uid(), 100) $$, '42501', null, 'a parent cannot give themselves points');
select throws_ok($$ select public.give_points(pg_temp.v('H'), '70000000-0000-0000-0000-00000000000b', 5, 'well done') $$,
  '22023', null, 'bonus notes must be encrypted');
select public.give_points(pg_temp.v('H'), '70000000-0000-0000-0000-00000000000b', 5, 'oh1.1.V2VsbA==');
select is(pg_temp.bal('70000000-0000-0000-0000-00000000000b'), '12/0', 'a parent gives bonus points');
select pg_temp.login('70000000-0000-0000-0000-00000000000c');
select throws_ok($$ select public.give_points(pg_temp.v('H'), auth.uid(), 5) $$, '42501', null, 'a teen cannot give points');

-- Outsiders see nothing
select pg_temp.login('70000000-0000-0000-0000-00000000000e');
select is((select count(*)::int from public.point_entries) + (select count(*)::int from public.rewards)
  + (select count(*)::int from public.reward_claims), 0, 'outsiders see no points, rewards or claims');

select * from finish();
rollback;
