-- Crash alerts: when the app files a crash report, the people who run OneHome
-- get a push on their own phone, at most once an hour. Uses the push service
-- that's already in place, so there's no extra account, key or cost.
--
-- The push says only which platform had a problem. The details stay in
-- crash_reports, readable only in the dashboard.

-- Who gets alerted. Nobody can read or change this through the app; add people
-- in the SQL editor:
--   insert into private.crash_alert_recipients select id from auth.users where email = '...';
create table private.crash_alert_recipients (
  user_id uuid primary key references auth.users (id) on delete cascade
);
alter table private.crash_alert_recipients enable row level security;
revoke all on private.crash_alert_recipients from public, anon, authenticated;

create table private.crash_alert_state (
  only_row boolean primary key default true check (only_row),
  last_sent_at timestamptz not null default '-infinity'
);
insert into private.crash_alert_state default values;
alter table private.crash_alert_state enable row level security;
revoke all on private.crash_alert_state from public, anon, authenticated;

create or replace function private.alert_on_crash()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_users uuid[];
begin
  select array_agg(user_id) into v_users from private.crash_alert_recipients;
  if v_users is null then return null; end if;

  update private.crash_alert_state set last_sent_at = now()
    where last_sent_at < now() - interval '1 hour';
  if not found then return null; end if;

  perform private.send_push(v_users, 'OneHome had a problem',
    'The app reported an error on ' || new.platform || '. Details are in Supabase, in crash_reports.',
    '{}'::jsonb);
  return null;
exception when others then
  -- An alert must never stop the report itself from being saved.
  return null;
end $$;
revoke execute on function private.alert_on_crash from public, anon, authenticated;

create trigger crash_reports_alert after insert on public.crash_reports
  for each row execute function private.alert_on_crash();
