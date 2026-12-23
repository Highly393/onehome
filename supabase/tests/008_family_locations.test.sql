-- Family map: opt-in, household-only, helpers can't watch, approximate is rounded.
begin;
create extension if not exists pgtap with schema extensions;
select plan(13);

insert into auth.users (id, email, raw_user_meta_data, aud, role) values
  ('80000000-0000-0000-0000-00000000000a', 'l1@test.dev', '{"display_name":"Parent"}', 'authenticated', 'authenticated'),
  ('80000000-0000-0000-0000-00000000000b', 'l2@test.dev', '{"display_name":"Teen"}', 'authenticated', 'authenticated'),
  ('80000000-0000-0000-0000-00000000000c', 'l3@test.dev', '{"display_name":"Nanny"}', 'authenticated', 'authenticated'),
  ('80000000-0000-0000-0000-00000000000d', 'l4@test.dev', '{"display_name":"Stranger"}', 'authenticated', 'authenticated');

create function pg_temp.login(p uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;
create temp table ctx (k text primary key, v text) on commit drop;
grant all on ctx to authenticated;
create function pg_temp.v(p text) returns uuid language sql as $$ select v::uuid from ctx where k = p $$;

select pg_temp.login('80000000-0000-0000-0000-00000000000a');
insert into ctx values ('H', public.create_household('Map family')::text);
insert into ctx select 'teen', code from public.create_invitation(pg_temp.v('H'), 'teen');
insert into ctx select 'helper', code from public.create_invitation(pg_temp.v('H'), 'helper');
select pg_temp.login('80000000-0000-0000-0000-00000000000b');
select public.accept_invitation((select v from ctx where k = 'teen'));
select pg_temp.login('80000000-0000-0000-0000-00000000000c');
select public.accept_invitation((select v from ctx where k = 'helper'));

-- Parent shares precisely
select pg_temp.login('80000000-0000-0000-0000-00000000000a');
select lives_ok(format($$ insert into public.member_locations (household_id, user_id, latitude, longitude, accuracy_m, place, sealed)
  values (%L, auth.uid(), 25.204849, 55.270783, 12, 'Downtown Dubai', null) $$, pg_temp.v('H')), 'parent turns on sharing');
select throws_ok(format($$ insert into public.member_locations (household_id, user_id, latitude, longitude, sealed)
  values (%L, '80000000-0000-0000-0000-00000000000b', 0, 0, 'oh1.1.QUJD') $$, pg_temp.v('H')), '42501', null, 'cannot share someone else''s location');

-- Teen shares approximately
select pg_temp.login('80000000-0000-0000-0000-00000000000b');
select lives_ok(format($$ insert into public.member_locations (household_id, user_id, latitude, longitude, accuracy_m, precise)
  values (%L, auth.uid(), 25.118765, 55.200432, 9, false) $$, pg_temp.v('H')), 'teen shares approximately');
select is((select (latitude, longitude, accuracy_m)::text from public.member_locations where user_id = auth.uid()),
  '(25.12,55.2,1000)', 'an approximate location is always rounded');
select is((select (latitude, longitude, accuracy_m, place)::text from public.member_locations where user_id = '80000000-0000-0000-0000-00000000000a'),
  '(25.204849,55.270783,12,"Downtown Dubai")', 'the family sees a precise location as shared');
select is((select count(*)::int from public.member_locations), 2, 'a family member sees everyone who shares');

-- Helper can share but not watch
select pg_temp.login('80000000-0000-0000-0000-00000000000c');
select lives_ok(format($$ insert into public.member_locations (household_id, user_id, latitude, longitude, place, sealed)
  values (%L, auth.uid(), 25.2, 55.3, 'Home', 'oh1.1.SEVMUA==') $$, pg_temp.v('H')), 'helper can share their own location, from an older app too');
select is((select (latitude, longitude, place)::text from public.member_locations where user_id = auth.uid()), '(0,0,)',
  'an older encrypted location keeps the other columns empty');
select is((select count(*)::int from public.member_locations), 1, 'helper sees only their own location');

-- Stranger sees nothing and can't join in
select pg_temp.login('80000000-0000-0000-0000-00000000000d');
select is((select count(*)::int from public.member_locations), 0, 'outsiders see nothing');
select throws_ok(format($$ insert into public.member_locations (household_id, user_id, latitude, longitude, sealed)
  values (%L, auth.uid(), 0, 0, 'oh1.1.QUJD') $$, pg_temp.v('H')), '42501', null, 'outsiders cannot add a location');

-- Turning sharing off removes it; only the owner can
select pg_temp.login('80000000-0000-0000-0000-00000000000a');
delete from public.member_locations where user_id = '80000000-0000-0000-0000-00000000000b';
select is((select count(*)::int from public.member_locations where user_id = '80000000-0000-0000-0000-00000000000b'), 1, 'a parent cannot switch off a teen''s sharing');
select pg_temp.login('80000000-0000-0000-0000-00000000000b');
delete from public.member_locations where user_id = auth.uid();
select is((select count(*)::int from public.member_locations where user_id = auth.uid()), 0, 'stopping sharing deletes the location');

select * from finish();
rollback;
