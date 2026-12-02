-- Crash reports: people can file them as themselves, nobody can read them,
-- they're rate limited, and they go when the account goes.
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

insert into auth.users (id, email, raw_user_meta_data, aud, role) values
  ('a0000000-0000-0000-0000-00000000000a', 'c1@test.dev', '{"display_name":"Mum"}', 'authenticated', 'authenticated'),
  ('a0000000-0000-0000-0000-00000000000b', 'c2@test.dev', '{"display_name":"Dad"}', 'authenticated', 'authenticated');

create function pg_temp.login(p uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;

select pg_temp.login('a0000000-0000-0000-0000-00000000000a');
select lives_ok($$ insert into public.crash_reports (platform, message, stack, screen) values ('ios', 'TypeError: x is undefined', 'at Home', '/tasks') $$,
  'a signed-in person can file a report');
select throws_ok($$ insert into public.crash_reports (user_id, platform, message) values ('a0000000-0000-0000-0000-00000000000b', 'ios', 'fake') $$,
  '42501', null, 'nobody can file a report as someone else');
select throws_ok($$ select * from public.crash_reports $$, '42501', null, 'reports cannot be read back by the app');
select throws_ok($$ insert into public.crash_reports (platform, message) values ('ios', repeat('x', 501)) $$,
  '23514', null, 'messages are capped at 500 characters');
select throws_ok($$ insert into public.crash_reports (platform, message) values ('symbian', 'x') $$,
  '23514', null, 'platform must be known');

-- 20 a minute; the first one above counts.
select lives_ok($$ insert into public.crash_reports (platform, message) select 'web', 'e' || g from generate_series(1, 19) g $$, 'up to 20 a minute is fine');
select throws_ok($$ insert into public.crash_reports (platform, message) values ('web', 'one too many') $$, 'P0429', null, 'the 21st in a minute is refused');

reset role;
delete from auth.users where id = 'a0000000-0000-0000-0000-00000000000a';
select is((select count(*)::int from public.crash_reports where user_id = 'a0000000-0000-0000-0000-00000000000a'), 0, 'reports are deleted with the account');

select * from finish();
rollback;
