-- Crash alerts: the people who run OneHome hear about crashes, at most once an
-- hour, without the error text, and nobody can add themselves to the list.
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

insert into auth.users (id, email, raw_user_meta_data, aud, role) values
  ('b0000000-0000-0000-0000-00000000000a', 'owner@test.dev', '{"display_name":"Owner"}', 'authenticated', 'authenticated'),
  ('b0000000-0000-0000-0000-00000000000b', 'mum@test.dev', '{"display_name":"Mum"}', 'authenticated', 'authenticated');
insert into public.push_tokens (token, user_id, platform) values
  ('ExponentPushToken[owner-device-123]', 'b0000000-0000-0000-0000-00000000000a', 'android'),
  ('ExponentPushToken[mum-device-12345]', 'b0000000-0000-0000-0000-00000000000b', 'ios');

create function pg_temp.login(p uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.alerts() returns setof jsonb language sql security definer as $$
  select p from net.http_request_queue q, jsonb_array_elements(convert_from(q.body, 'utf8')::jsonb) p
  where p->>'title' = 'OneHome had a problem'
$$;
grant execute on function pg_temp.alerts to authenticated;

select pg_temp.login('b0000000-0000-0000-0000-00000000000b');
select throws_ok($$ insert into private.crash_alert_recipients values ('b0000000-0000-0000-0000-00000000000b') $$,
  '42501', null, 'nobody can add themselves to the alert list');
select throws_ok($$ select * from private.crash_alert_recipients $$, '42501', null, 'the alert list cannot be read');
select lives_ok($$ insert into public.crash_reports (platform, message) values ('ios', 'nobody listening') $$,
  'reports are saved when nobody is on the list');

reset role;
select is((select count(*)::int from pg_temp.alerts()), 0, 'and no alert goes out');
insert into private.crash_alert_recipients values ('b0000000-0000-0000-0000-00000000000a');

select pg_temp.login('b0000000-0000-0000-0000-00000000000b');
insert into public.crash_reports (platform, message) values ('ios', 'secret detail');
insert into public.crash_reports (platform, message) values ('ios', 'second within the hour');
select is((select array_agg(p->>'to') from pg_temp.alerts() p), array['ExponentPushToken[owner-device-123]'],
  'one alert an hour, only to the owner');
select ok((select bool_and(p::text not like '%secret detail%') from pg_temp.alerts() p), 'the error text is not in the push');

reset role;
update private.crash_alert_state set last_sent_at = now() - interval '61 minutes';
select pg_temp.login('b0000000-0000-0000-0000-00000000000b');
insert into public.crash_reports (platform, message) values ('web', 'later');
select is((select count(*)::int from pg_temp.alerts()), 2, 'an hour later the next crash alerts again');

reset role;
delete from auth.users where id = 'b0000000-0000-0000-0000-00000000000a';
select is((select count(*)::int from private.crash_alert_recipients), 0, 'a deleted account leaves the list');

select * from finish();
rollback;
