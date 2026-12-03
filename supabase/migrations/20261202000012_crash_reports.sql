-- Crash reports: when the app hits an error, it saves a short technical note
-- here so problems can be found and fixed. Free, and kept in our own database
-- instead of a third-party service.
--
-- Privacy: reports carry the error text, the code location (stack), the
-- screen path and the platform. Never family content: everything families
-- write is end-to-end encrypted, so the app only ever holds it on the phone.
-- People can't read any reports (only the project owner, in the dashboard).
-- Reports are deleted after 30 days, and with the person's account.

create table public.crash_reports (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users (id) on delete cascade default auth.uid(),
  created_at timestamptz not null default now(),
  platform text not null check (platform in ('ios', 'android', 'web')),
  app_version text check (char_length(app_version) <= 40),
  screen text check (char_length(screen) <= 200),
  message text not null check (char_length(message) between 1 and 500),
  stack text check (char_length(stack) <= 4000),
  fatal boolean not null default false
);
create index crash_reports_created_idx on public.crash_reports (created_at);
create index crash_reports_user_idx on public.crash_reports (user_id);

alter table public.crash_reports enable row level security;
revoke all on public.crash_reports from anon, authenticated;
grant insert (platform, app_version, screen, message, stack, fatal) on public.crash_reports to authenticated;

-- Signed-in people may add reports as themselves; nobody may read them.
create policy crash_reports_insert on public.crash_reports for insert to authenticated
  with check (user_id = (select auth.uid()));

-- At most 20 reports a minute per person, and nothing older than 30 days.
create or replace function private.before_crash_report()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_rate('crash', 20, 60);
  delete from public.crash_reports where created_at < now() - interval '30 days';
  return new;
end $$;
create trigger crash_reports_guard before insert on public.crash_reports
  for each row execute function private.before_crash_report();
