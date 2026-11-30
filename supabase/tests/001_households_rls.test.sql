-- Households, membership, roles and invitations: RLS + RPC enforcement.
begin;
create extension if not exists pgtap with schema extensions;
select plan(32);

-- Test users ----------------------------------------------------------------
insert into auth.users (id, email, raw_user_meta_data, aud, role) values
  ('00000000-0000-0000-0000-00000000000a', 'owner@test.dev', '{"display_name":"Olivia Owner"}', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000000b', 'adult@test.dev', '{"display_name":"Adam Adult"}', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000000c', 'child@test.dev', '{"display_name":"Cleo Child"}', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000000d', 'stranger@test.dev', '{"display_name":"Sam Stranger"}', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000000e', 'admin@test.dev', '{"display_name":"Ada Admin"}', 'authenticated', 'authenticated');

create function pg_temp.login(p uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.logout() returns void language sql as $$
  select set_config('role', 'postgres', true), set_config('request.jwt.claims', '', true);
$$;

select is((select display_name from public.profiles where id = '00000000-0000-0000-0000-00000000000a'),
  'Olivia Owner', 'profile is created from sign-up metadata');

-- Owner creates a household ---------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-00000000000a');
create temp table ctx (k text primary key, v text) on commit drop;
grant all on ctx to authenticated;
insert into ctx values ('hh', public.create_household('The Testers', 'family', 'Asia/Dubai', 'Mum')::text);

select is((select role::text from public.household_members
  where household_id = (select v::uuid from ctx where k='hh') and user_id = auth.uid()), 'owner', 'creator becomes owner');
select is((select count(*)::int from public.households), 1, 'owner sees own household');
select throws_ok($$ insert into public.households (name) values ('Sneaky') $$, '42501', null,
  'direct household insert is blocked');
select throws_ok($$ insert into public.household_members (household_id, user_id, role)
  values ((select v::uuid from ctx where k='hh'), '00000000-0000-0000-0000-00000000000d', 'owner') $$,
  '42501', null, 'direct member insert is blocked');

-- Invitations -----------------------------------------------------------------
insert into ctx select 'code_adult', code from public.create_invitation((select v::uuid from ctx where k='hh'), 'adult');
insert into ctx select 'code_child', code from public.create_invitation((select v::uuid from ctx where k='hh'), 'child');
insert into ctx select 'code_admin', code from public.create_invitation((select v::uuid from ctx where k='hh'), 'admin');
insert into ctx select 'code_email', code from public.create_invitation((select v::uuid from ctx where k='hh'), 'adult', 'someone@else.dev');
select is(char_length((select v from ctx where k='code_adult')), 12, 'invite code is 12 chars');
select throws_ok($$ select token_hash from public.household_invitations $$, '42501', null,
  'token hashes are not readable by clients');
select is((select count(*)::int from public.household_invitations), 4, 'admin can list invitations');
select throws_ok($$ select * from public.create_invitation((select v::uuid from ctx where k='hh'), 'owner') $$,
  '42501', null, 'cannot invite an owner');

-- Stranger cannot see anything, cannot invite.
select pg_temp.login('00000000-0000-0000-0000-00000000000d');
select is((select count(*)::int from public.households), 0, 'stranger sees no households');
select is((select count(*)::int from public.household_members), 0, 'stranger sees no members');
select is((select count(*)::int from public.household_invitations), 0, 'stranger sees no invitations');
select throws_ok($$ select * from public.create_invitation((select v::uuid from ctx where k='hh'), 'adult') $$,
  '42501', null, 'stranger cannot create invitations');
select is((select count(*)::int from public.profiles), 1, 'stranger only sees own profile');
select is((select count(*)::int from public.preview_invitation('NOT-A-REAL-CODE')), 0, 'bad code previews nothing');
select throws_ok($$ select public.accept_invitation('NOTAREALCODE') $$, 'P0002', null, 'bad code is rejected');
select throws_ok($$ select public.accept_invitation((select v from ctx where k='code_email')) $$, '42501', null,
  'email-bound invitation rejects other accounts');

-- Adult accepts (case/format-insensitive code).
select pg_temp.login('00000000-0000-0000-0000-00000000000b');
select is((select household_name from public.preview_invitation(lower((select v from ctx where k='code_adult')))),
  'The Testers', 'valid code previews household');
select lives_ok($$ select public.accept_invitation(lower((select v from ctx where k='code_adult')), 'Dad') $$,
  'adult accepts invitation');
select is((select count(*)::int from public.household_members), 2, 'new member sees roster');
select is((select count(*)::int from public.profiles), 2, 'members see each other''s profiles');

-- Single-use.
select pg_temp.login('00000000-0000-0000-0000-00000000000c');
select throws_ok($$ select public.accept_invitation((select v from ctx where k='code_adult')) $$, 'P0002', null,
  'invitation is single-use');
select lives_ok($$ select public.accept_invitation((select v from ctx where k='code_child')) $$, 'child joins');

select pg_temp.login('00000000-0000-0000-0000-00000000000e');
select lives_ok($$ select public.accept_invitation((select v from ctx where k='code_admin')) $$, 'admin joins');

-- Role management ---------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-00000000000b');
select throws_ok($$ select public.update_member((select v::uuid from ctx where k='hh'), auth.uid(), 'admin') $$,
  '42501', null, 'adult cannot elevate self');
select throws_ok($$ update public.household_members set role = 'owner' where user_id = auth.uid() $$,
  '42501', null, 'direct role update is blocked');
select throws_ok($$ select public.remove_member((select v::uuid from ctx where k='hh'), '00000000-0000-0000-0000-00000000000c') $$,
  '42501', null, 'adult cannot remove others');

select pg_temp.login('00000000-0000-0000-0000-00000000000e');
select throws_ok($$ select public.update_member((select v::uuid from ctx where k='hh'), '00000000-0000-0000-0000-00000000000a', 'adult') $$,
  '42501', null, 'admin cannot demote owner');
select lives_ok($$ select public.update_member((select v::uuid from ctx where k='hh'), '00000000-0000-0000-0000-00000000000c', 'teen') $$,
  'admin can change a child to teen');
select throws_ok($$ select public.remove_member((select v::uuid from ctx where k='hh'), '00000000-0000-0000-0000-00000000000a') $$,
  '42501', null, 'owner cannot be removed');

select pg_temp.login('00000000-0000-0000-0000-00000000000b');
select lives_ok($$ select public.remove_member((select v::uuid from ctx where k='hh'), auth.uid()) $$, 'member can leave');
select is((select count(*)::int from public.households), 0, 'former member loses access');

select pg_temp.logout();
select * from finish();
rollback;
