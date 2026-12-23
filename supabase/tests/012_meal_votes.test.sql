-- Family meal vote: every member can suggest and vote, the family's majority
-- settles the meal, and outsiders can't see or touch any of it.
begin;
create extension if not exists pgtap with schema extensions;
select plan(21);

insert into auth.users (id, email, raw_user_meta_data, aud, role) values
  ('61000000-0000-0000-0000-00000000000a', 'v1@test.dev', '{"display_name":"Parent"}', 'authenticated', 'authenticated'),
  ('61000000-0000-0000-0000-00000000000b', 'v2@test.dev', '{"display_name":"Kid"}', 'authenticated', 'authenticated'),
  ('61000000-0000-0000-0000-00000000000c', 'v3@test.dev', '{"display_name":"Teen"}', 'authenticated', 'authenticated'),
  ('61000000-0000-0000-0000-00000000000d', 'v4@test.dev', '{"display_name":"Stranger"}', 'authenticated', 'authenticated');

create function pg_temp.login(p uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;
create temp table ctx (k text primary key, v text) on commit drop;
grant all on ctx to authenticated;
create function pg_temp.v(p text) returns uuid language sql as $$ select v::uuid from ctx where k = p $$;

select pg_temp.login('61000000-0000-0000-0000-00000000000a');
insert into ctx values ('H', public.create_household('Vote family')::text);
insert into ctx select 'kid_code', code from public.create_invitation(pg_temp.v('H'), 'child');
insert into ctx select 'teen_code', code from public.create_invitation(pg_temp.v('H'), 'teen');
select pg_temp.login('61000000-0000-0000-0000-00000000000b');
select public.accept_invitation((select v from ctx where k = 'kid_code'));
select pg_temp.login('61000000-0000-0000-0000-00000000000c');
select public.accept_invitation((select v from ctx where k = 'teen_code'));

-- Suggestions
select pg_temp.login('61000000-0000-0000-0000-00000000000b');
select lives_ok($$ with x as (
    insert into public.meal_options (household_id, day, slot, recipe_id) values (pg_temp.v('H'), current_date + 1, 'dinner', 'paneer_tikka') returning id)
  insert into ctx select 'A', id::text from x $$,
  'a child suggests a dish');
select is((select suggested_by from public.meal_options where id = pg_temp.v('A')), '61000000-0000-0000-0000-00000000000b'::uuid,
  'the suggester is always the caller');
select throws_ok($$ insert into public.meal_options (household_id, day, slot, recipe_id) values (pg_temp.v('H'), current_date + 1, 'dinner', 'Paneer tikka!') $$,
  '23514', null, 'a dish must be a recipe id');
select throws_ok($$ insert into public.meal_options (household_id, day, slot, recipe_id) values (pg_temp.v('H'), current_date - 5, 'dinner', 'dal_tadka') $$,
  '22023', null, 'no voting on meals long gone');

select pg_temp.login('61000000-0000-0000-0000-00000000000a');
with x as (
  insert into public.meal_options (household_id, day, slot, recipe_id) values (pg_temp.v('H'), current_date + 1, 'dinner', 'dal_tadka') returning id)
insert into ctx select 'B', id::text from x;
with x as (
  insert into public.meal_options (household_id, day, slot, recipe_id) values (pg_temp.v('H'), current_date + 1, 'lunch', 'oh1.1.Q0NDQw==') returning id)
insert into ctx select 'C', id::text from x;

-- Votes
select pg_temp.login('61000000-0000-0000-0000-00000000000b');
select lives_ok($$ insert into public.meal_votes (option_id, household_id, vote) values (pg_temp.v('A'), pg_temp.v('H'), 1) $$, 'a child votes');
select lives_ok($$ insert into public.meal_votes (option_id, household_id, user_id, vote) values (pg_temp.v('B'), pg_temp.v('H'), '61000000-0000-0000-0000-00000000000a', 1) $$,
  'a vote naming someone else is recorded as your own');
select is((select count(*)::int from public.meal_votes where user_id = '61000000-0000-0000-0000-00000000000a'), 0, 'no vote was cast for the parent');
-- That attempt became the child's own yes on B; take it back.
delete from public.meal_votes where option_id = pg_temp.v('B') and user_id = auth.uid();
select throws_ok($$ insert into public.meal_votes (option_id, household_id, vote) values (pg_temp.v('A'), pg_temp.v('H'), 2) $$,
  '23514', null, 'a vote is yes or no');
select is(public.settle_meal_vote(pg_temp.v('A')), 'open', 'one yes out of three is not a majority');
select throws_ok($$ select public.settle_meal_vote(pg_temp.v('A'), true) $$, '42501', null, 'a child cannot pick without a majority');

select pg_temp.login('61000000-0000-0000-0000-00000000000c');
select lives_ok($$ insert into public.meal_votes (option_id, household_id, vote) values (pg_temp.v('A'), pg_temp.v('H'), -1) $$, 'the teen votes no');
select lives_ok($$ update public.meal_votes set vote = 1 where option_id = pg_temp.v('A') and user_id = auth.uid() $$, 'and changes their mind');
update public.meal_votes set vote = 1, user_id = '61000000-0000-0000-0000-00000000000b' where option_id = pg_temp.v('A') and user_id = auth.uid();
select is((select count(*)::int from public.meal_votes where option_id = pg_temp.v('A')), 2, 'cannot rewrite a vote as someone else''s');

-- Outsiders
select pg_temp.login('61000000-0000-0000-0000-00000000000d');
select is((select count(*)::int from public.meal_options), 0, 'outsiders see no ideas');
select is((select count(*)::int from public.meal_votes), 0, 'outsiders see no votes');
select throws_ok($$ insert into public.meal_options (household_id, day, slot, recipe_id) values (pg_temp.v('H'), current_date + 1, 'lunch', 'oh1.1.Q0NDQw==') $$,
  '42501', null, 'outsiders cannot suggest');
select throws_ok($$ select public.settle_meal_vote(pg_temp.v('A')) $$, '42501', null, 'outsiders cannot settle a vote');

-- Agreement: 2 of 3 said yes, nothing else has as many
select pg_temp.login('61000000-0000-0000-0000-00000000000b');
select is(public.settle_meal_vote(pg_temp.v('A')), 'agreed', 'the majority settles the meal');
select is((select (recipe_id, locked)::text from public.meal_plans where household_id = pg_temp.v('H') and day = current_date + 1 and slot = 'dinner'),
  '(paneer_tikka,t)', 'the agreed dish is in the plan and locked');
select is((select count(*)::int from public.meal_options where household_id = pg_temp.v('H') and slot = 'dinner'), 0, 'the meal''s ideas are cleared');

-- A parent breaks a deadlock
select pg_temp.login('61000000-0000-0000-0000-00000000000a');
select is(public.settle_meal_vote(pg_temp.v('C'), true), 'picked', 'a parent can pick an idea for the family, an older encrypted one too');

select * from finish();
rollback;
