-- Meal planner: food profiles stay private, rules are anonymised, plans are shared.
begin;
create extension if not exists pgtap with schema extensions;
select plan(17);

insert into auth.users (id, email, raw_user_meta_data, aud, role) values
  ('60000000-0000-0000-0000-00000000000a', 'm1@test.dev', '{"display_name":"Parent"}', 'authenticated', 'authenticated'),
  ('60000000-0000-0000-0000-00000000000b', 'm2@test.dev', '{"display_name":"Kid"}', 'authenticated', 'authenticated'),
  ('60000000-0000-0000-0000-00000000000c', 'm3@test.dev', '{"display_name":"Stranger"}', 'authenticated', 'authenticated');

create function pg_temp.login(p uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;
create temp table ctx (k text primary key, v text) on commit drop;
grant all on ctx to authenticated;
create function pg_temp.v(p text) returns uuid language sql as $$ select v::uuid from ctx where k = p $$;

select pg_temp.login('60000000-0000-0000-0000-00000000000a');
insert into ctx values ('H', public.create_household('Meal family')::text);
insert into ctx select 'code', code from public.create_invitation(pg_temp.v('H'), 'child');
select pg_temp.login('60000000-0000-0000-0000-00000000000b');
select public.accept_invitation((select v from ctx where k = 'code'));

-- Profiles
select pg_temp.login('60000000-0000-0000-0000-00000000000a');
select lives_ok($$ insert into public.food_profiles (user_id, diet, allergies, weight_kg) values (auth.uid(), 'vegan', '{nuts}', 80) $$, 'adult saves a food profile');
select is((select (diet, allergies, weight_kg)::text from public.food_profiles where user_id = auth.uid()), '(vegan,{nuts},80.0)', 'and it is kept as written');
select throws_ok($$ insert into public.food_profiles (user_id, diet) values ('60000000-0000-0000-0000-00000000000b', 'any') $$,
  '42501', null, 'cannot write someone else''s profile');
-- An older app still saves an encrypted profile; nothing readable is kept next to it.
update public.food_profiles set sealed = 'oh1.s.RUZHSA==' where user_id = auth.uid();
select is((select (diet, allergies, weight_kg)::text from public.food_profiles where user_id = auth.uid()), '(any,{},)',
  'an older encrypted profile keeps the other columns empty');

select pg_temp.login('60000000-0000-0000-0000-00000000000b');
select lives_ok($$ insert into public.food_profiles (user_id, diet, weight_kg) values (auth.uid(), 'vegetarian', 30) $$, 'child saves a profile');
select is((select weight_kg from public.food_profiles where user_id = auth.uid()), null, 'a child''s weight is never stored');
select is((select count(*)::int from public.food_profiles), 1, 'a member sees only their own profile');

select pg_temp.login('60000000-0000-0000-0000-00000000000a');
select is((select count(*)::int from public.food_profiles where user_id = '60000000-0000-0000-0000-00000000000b'), 0,
  'a parent cannot read the child''s health details');

-- Anonymous rules for the planner
select lives_ok($$ select public.set_food_rules(pg_temp.v('H'), '{"allergies":["nuts"]}') $$, 'a member shares food rules');
select throws_ok($$ select public.set_food_rules(pg_temp.v('H'), 'nuts, dairy') $$, '23514', null, 'rules must be a JSON object');
select pg_temp.login('60000000-0000-0000-0000-00000000000b');
select public.set_food_rules(pg_temp.v('H'), 'oh1.1.UVJTVA==');
select is((select count(*)::int from public.food_rule_shares where household_id = pg_temp.v('H')), 2, 'members see every share, older encrypted ones too');
select throws_ok($$ select user_id from public.food_rule_shares $$, '42501', null, 'shares never reveal whose they are');

select pg_temp.login('60000000-0000-0000-0000-00000000000c');
select throws_ok($$ select public.set_food_rules(pg_temp.v('H'), '{}') $$, '42501', null, 'outsiders cannot add rules');

-- Meal plans
select pg_temp.login('60000000-0000-0000-0000-00000000000a');
select lives_ok($$ insert into public.meal_plans (household_id, day, slot, recipe_id) values (pg_temp.v('H'), current_date, 'dinner', 'dal_tadka') $$,
  'an adult plans dinner');
select pg_temp.login('60000000-0000-0000-0000-00000000000b');
select is((select recipe_id from public.meal_plans where household_id = pg_temp.v('H')), 'dal_tadka', 'the child can see the plan');
select throws_ok($$ insert into public.meal_plans (household_id, day, slot, recipe_id) values (pg_temp.v('H'), current_date, 'lunch', 'pizza') $$,
  '42501', null, 'a child cannot change the plan');
select pg_temp.login('60000000-0000-0000-0000-00000000000c');
select is((select count(*)::int from public.meal_plans), 0, 'outsiders see no plans');

select * from finish();
rollback;
