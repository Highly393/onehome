-- Security and privacy hardening:
--  * per-user write rate limits (abuse / runaway-client protection)
--  * self-service account deletion (App Store / Play requirement, GDPR erasure)
--  * self-service data export (GDPR access / portability)

-- ---------------------------------------------------------------------------
-- Rate limiting. Events live in the private schema (not exposed by the API).
-- ---------------------------------------------------------------------------
create table private.rate_events (
  user_id uuid not null,
  bucket text not null,
  at timestamptz not null default now()
);
create index rate_events_lookup on private.rate_events (user_id, bucket, at);

-- Raises if the caller has done more than p_max actions in p_bucket within
-- p_seconds. Old events for the caller are pruned on each check.
create or replace function private.check_rate(p_bucket text, p_max int, p_seconds int)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_count int;
begin
  if v_uid is null then return; end if; -- service / migration context
  delete from private.rate_events
  where user_id = v_uid and bucket = p_bucket and at < now() - make_interval(secs => p_seconds);
  select count(*) into v_count from private.rate_events where user_id = v_uid and bucket = p_bucket;
  if v_count >= p_max then
    raise exception 'You are doing that too quickly. Please wait a moment and try again.' using errcode = 'P0429';
  end if;
  insert into private.rate_events (user_id, bucket) values (v_uid, p_bucket);
end $$;

-- Trigger wrapper: TG_ARGV = (bucket, max, seconds).
create or replace function private.throttle()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_rate(tg_argv[0], tg_argv[1]::int, tg_argv[2]::int);
  return new;
end $$;

create trigger throttle_messages before insert on public.messages
  for each row execute function private.throttle('messages', '60', '60');
create trigger throttle_tasks before insert on public.tasks
  for each row execute function private.throttle('content', '200', '60');
create trigger throttle_events before insert on public.events
  for each row execute function private.throttle('content', '200', '60');
create trigger throttle_items before insert on public.shopping_items
  for each row execute function private.throttle('content', '200', '60');
create trigger throttle_library before insert on public.library_items
  for each row execute function private.throttle('content', '200', '60');
create trigger throttle_announcements before insert on public.announcements
  for each row execute function private.throttle('announcements', '20', '3600');
create trigger throttle_reminders before insert on public.reminders
  for each row execute function private.throttle('content', '200', '60');
create trigger throttle_invitations before insert on public.household_invitations
  for each row execute function private.throttle('invitations', '30', '3600');

-- Throttle invite-code guessing on top of the 31^12 code space.
create or replace function public.preview_invitation(p_code text)
returns table (household_name text, role public.household_role, expires_at timestamptz)
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then return; end if;
  perform private.check_rate('invite_lookup', 20, 600);
  return query
    select h.name, i.role, i.expires_at
    from public.household_invitations i
    join public.households h on h.id = i.household_id
    where i.token_hash = private.hash_code(p_code)
      and i.accepted_at is null and i.revoked_at is null and i.expires_at > now();
end $$;

-- accept_invitation re-declared with the same body plus the rate check.
create or replace function public.accept_invitation(p_code text, p_title text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_inv public.household_invitations;
  v_email text;
begin
  if v_uid is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  perform private.check_rate('invite_lookup', 20, 600);
  select * into v_inv from public.household_invitations
  where token_hash = private.hash_code(p_code)
  for update;
  if not found or v_inv.revoked_at is not null or v_inv.accepted_at is not null or v_inv.expires_at <= now() then
    raise exception 'This invitation is invalid or has expired' using errcode = 'P0002';
  end if;
  if v_inv.email is not null then
    select lower(email) into v_email from auth.users where id = v_uid;
    if v_email is distinct from v_inv.email then
      raise exception 'This invitation was sent to a different email address' using errcode = '42501';
    end if;
  end if;
  if private.is_household_member(v_inv.household_id, v_uid) then
    raise exception 'You are already a member of this household' using errcode = '23505';
  end if;
  insert into public.household_members (household_id, user_id, role, title)
  values (v_inv.household_id, v_uid, v_inv.role, nullif(btrim(coalesce(p_title, '')), ''));
  update public.household_invitations set accepted_by = v_uid, accepted_at = now() where id = v_inv.id;
  perform private.log_activity(v_inv.household_id, 'joined', 'member', v_uid, 'joined the household');
  return v_inv.household_id;
end $$;

-- ---------------------------------------------------------------------------
-- Account deletion. Households the caller owns alone are deleted with them;
-- an owner of a household with other members must transfer ownership first,
-- so a family never loses its shared data by surprise. The caller's private
-- messages and personal data are removed; shared household items they
-- created (tasks, events, list items) stay, attributed to "Former member".
-- ---------------------------------------------------------------------------
create or replace function public.delete_account()
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_blocking text;
begin
  if v_uid is null then raise exception 'Not authenticated' using errcode = '28000'; end if;

  select string_agg(h.name, ', ') into v_blocking
  from public.household_members m
  join public.households h on h.id = m.household_id
  where m.user_id = v_uid and m.role = 'owner'
    and exists (select 1 from public.household_members o where o.household_id = m.household_id and o.user_id <> v_uid);
  if v_blocking is not null then
    raise exception 'Transfer ownership of % before deleting your account', v_blocking using errcode = 'P0001';
  end if;

  delete from public.households h
  where exists (select 1 from public.household_members m where m.household_id = h.id and m.user_id = v_uid and m.role = 'owner');

  delete from public.messages where sender_id = v_uid;
  delete from public.conversations c
  where c.kind = 'direct' and exists (select 1 from public.conversation_members m where m.conversation_id = c.id and m.user_id = v_uid);
  delete from private.rate_events where user_id = v_uid;

  -- Cascades to profile, memberships, notifications, preferences, reminders, reads.
  delete from auth.users where id = v_uid;
end $$;

-- ---------------------------------------------------------------------------
-- Data export: everything stored about or by the caller, as JSON.
-- ---------------------------------------------------------------------------
create or replace function public.export_my_data()
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  perform private.check_rate('export', 5, 3600);
  return jsonb_build_object(
    'exported_at', now(),
    'account', (select jsonb_build_object('id', u.id, 'email', u.email, 'created_at', u.created_at) from auth.users u where u.id = v_uid),
    'profile', (select to_jsonb(p) from public.profiles p where p.id = v_uid),
    'memberships', coalesce((select jsonb_agg(jsonb_build_object('household', h.name, 'role', m.role, 'title', m.title, 'joined_at', m.joined_at))
      from public.household_members m join public.households h on h.id = m.household_id where m.user_id = v_uid), '[]'),
    'notification_preferences', (select to_jsonb(n) from public.notification_preferences n where n.user_id = v_uid),
    'tasks_created_or_assigned', coalesce((select jsonb_agg(to_jsonb(t)) from public.tasks t where t.created_by = v_uid or t.assignee_id = v_uid), '[]'),
    'events_created', coalesce((select jsonb_agg(to_jsonb(e)) from public.events e where e.created_by = v_uid), '[]'),
    'reminders', coalesce((select jsonb_agg(to_jsonb(r)) from public.reminders r where r.created_by = v_uid), '[]'),
    'announcements', coalesce((select jsonb_agg(to_jsonb(a)) from public.announcements a where a.author_id = v_uid), '[]'),
    'messages_sent', coalesce((select jsonb_agg(jsonb_build_object('body', x.body, 'created_at', x.created_at)) from public.messages x where x.sender_id = v_uid), '[]'),
    'library_items', coalesce((select jsonb_agg(to_jsonb(l)) from public.library_items l where l.created_by = v_uid), '[]'),
    'shopping_items_added', coalesce((select jsonb_agg(jsonb_build_object('name', s.name, 'created_at', s.created_at)) from public.shopping_items s where s.created_by = v_uid), '[]')
  );
end $$;

revoke execute on function public.delete_account, public.export_my_data, public.preview_invitation, public.accept_invitation from public, anon;
grant execute on function public.delete_account, public.export_my_data, public.preview_invitation, public.accept_invitation to authenticated;
