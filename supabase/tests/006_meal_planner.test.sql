-- Meal planner: food profiles stay private, rules are anonymised, plans are shared.
begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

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
select lives_ok($$ insert into public.food_profiles (user_id, cuisines, diet, allergies, health, weight_kg, goal)
  values (auth.uid(), '{north_indian,mediterranean}', 'vegetarian', '{nuts}', '{low_sugar}', 82.5, 'lose') $$, 'adult saves a food profile');
select throws_ok($$ insert into public.food_profiles (user_id) values ('60000000-0000-0000-0000-00000000000b') $$,
  '42501', null, 'cannot write someone else''s profile');
select throws_ok($$ update public.food_profiles set health = '{chocolate}' where user_id = auth.uid() $$,
  '23514', null, 'only known health tags are accepted');

select pg_temp.login('60000000-0000-0000-0000-00000000000b');
select lives_ok($$ insert into public.food_profiles (user_id, diet, allergies, weight_kg) values (auth.uid(), 'eggetarian', '{dairy}', 35) $$,
  'child saves a profile');
select is((select weight_kg from public.food_profiles where user_id = auth.uid()), null, 'weight is never stored for a child');
select is((select count(*)::int from public.food_profiles), 1, 'a member sees only their own profile');

select pg_temp.login('60000000-0000-0000-0000-00000000000a');
select is((select count(*)::int from public.food_profiles where user_id = '60000000-0000-0000-0000-00000000000b'), 0,
  'a parent cannot read the child''s health details');

-- Anonymised rules
select is((public.household_food_rules(pg_temp.v('H')) -> 'diets') @> '["vegetarian","eggetarian"]'::jsonb, true, 'rules combine diets');
select is((public.household_food_rules(pg_temp.v('H')) -> 'allergies') @> '["nuts","dairy"]'::jsonb, true, 'rules combine allergies');
select is((public.household_food_rules(pg_temp.v('H')) -> 'health') @> '["low_sugar","light_meals"]'::jsonb, true, 'a weight-loss goal becomes "light meals"');
select is(public.household_food_rules(pg_temp.v('H'))::text ~ '(Parent|Kid|60000000|82)', false, 'rules carry no names, ids or weights');

select pg_temp.login('60000000-0000-0000-0000-00000000000c');
select throws_ok($$ select public.household_food_rules(pg_temp.v('H')) $$, '42501', null, 'outsiders cannot read a household''s rules');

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
