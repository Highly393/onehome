-- OneHome core: profiles, households, membership, roles, invitations.
-- Security model: every table has RLS. Membership/role checks live in the
-- `private` schema (not exposed through the Data API). Privileged writes
-- (household creation, role changes, invitations) go through SECURITY DEFINER
-- RPCs that validate the caller, so clients can never elevate themselves.

create extension if not exists pgcrypto with schema extensions;

create schema if not exists private;
grant usage on schema private to authenticated;

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------
create type public.household_role as enum ('owner', 'admin', 'adult', 'teen', 'child', 'helper');
create type public.household_kind as enum ('family', 'couple', 'single_parent', 'multi_generational', 'shared_home');

-- ---------------------------------------------------------------------------
-- Generic updated_at trigger
-- ---------------------------------------------------------------------------
create or replace function private.touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- Profiles (one per auth user). Deliberately minimal: no birthdate, phone or
-- address, to limit personal data held about children.
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 60),
  avatar_color text not null default '#10B981' check (avatar_color ~ '^#[0-9A-Fa-f]{6}$'),
  timezone text not null default 'UTC' check (char_length(timezone) between 1 and 64),
  onboarded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger profiles_touch before update on public.profiles
  for each row execute function private.touch_updated_at();

create or replace function private.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_name text := nullif(btrim(coalesce(new.raw_user_meta_data ->> 'display_name', '')), '');
begin
  insert into public.profiles (id, display_name)
  values (new.id, left(coalesce(v_name, split_part(coalesce(new.email, 'Member'), '@', 1), 'Member'), 60));
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

-- ---------------------------------------------------------------------------
-- Households and membership
-- ---------------------------------------------------------------------------
create table public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 60),
  kind public.household_kind not null default 'family',
  timezone text not null default 'UTC' check (char_length(timezone) between 1 and 64),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger households_touch before update on public.households
  for each row execute function private.touch_updated_at();

create table public.household_members (
  household_id uuid not null references public.households (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.household_role not null,
  title text check (title is null or char_length(btrim(title)) between 1 and 30),
  joined_at timestamptz not null default now(),
  primary key (household_id, user_id),
  -- Lets the Data API embed member profiles (profiles.id = auth user id).
  constraint household_members_profile_fk foreign key (user_id) references public.profiles (id) on delete cascade
);
create index household_members_user_idx on public.household_members (user_id);
-- Exactly one owner per household.
create unique index household_one_owner on public.household_members (household_id) where role = 'owner';

-- ---------------------------------------------------------------------------
-- Private helpers used by RLS. SECURITY DEFINER avoids recursive RLS on
-- household_members; STABLE lets Postgres cache per statement.
-- ---------------------------------------------------------------------------
create or replace function private.member_role(p_household uuid)
returns public.household_role language sql stable security definer set search_path = '' as $$
  select m.role from public.household_members m
  where m.household_id = p_household and m.user_id = (select auth.uid())
$$;

create or replace function private.is_member(p_household uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.household_members m
    where m.household_id = p_household and m.user_id = (select auth.uid())
  )
$$;

create or replace function private.has_role(p_household uuid, p_roles public.household_role[])
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(private.member_role(p_household) = any (p_roles), false)
$$;

create or replace function private.is_admin(p_household uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.has_role(p_household, array['owner', 'admin']::public.household_role[])
$$;

create or replace function private.is_household_member(p_household uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.household_members m
    where m.household_id = p_household and m.user_id = p_user
  )
$$;

create or replace function private.shares_household(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.household_members a
    join public.household_members b on b.household_id = a.household_id
    where a.user_id = (select auth.uid()) and b.user_id = p_user
  )
$$;

grant execute on all functions in schema private to authenticated;

-- ---------------------------------------------------------------------------
-- Invitations: only a SHA-256 hash of the code is stored. Codes are shown
-- once to the inviter and are single-use with an expiry.
-- ---------------------------------------------------------------------------
create table public.household_invitations (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  role public.household_role not null check (role <> 'owner'),
  token_hash bytea not null unique,
  email text check (email is null or email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  created_by uuid references auth.users (id) on delete set null,
  expires_at timestamptz not null default now() + interval '7 days',
  accepted_by uuid references auth.users (id) on delete set null,
  accepted_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create index household_invitations_household_idx on public.household_invitations (household_id);

-- ---------------------------------------------------------------------------
-- Activity feed (written only by triggers / definer functions)
-- ---------------------------------------------------------------------------
create table public.activity (
  id bigint generated always as identity primary key,
  household_id uuid not null references public.households (id) on delete cascade,
  actor_id uuid references auth.users (id) on delete set null,
  verb text not null check (char_length(verb) <= 40),
  entity_type text not null check (char_length(entity_type) <= 40),
  entity_id uuid,
  summary text not null check (char_length(summary) <= 200),
  created_at timestamptz not null default now()
);
create index activity_household_created_idx on public.activity (household_id, created_at desc);

create or replace function private.log_activity(
  p_household uuid, p_verb text, p_entity_type text, p_entity_id uuid, p_summary text
) returns void language sql security definer set search_path = '' as $$
  insert into public.activity (household_id, actor_id, verb, entity_type, entity_id, summary)
  values (p_household, (select auth.uid()), p_verb, p_entity_type, p_entity_id, left(p_summary, 200));
$$;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.households enable row level security;
alter table public.household_members enable row level security;
alter table public.household_invitations enable row level security;
alter table public.activity enable row level security;

-- profiles: see yourself and people you share a household with; edit yourself.
create policy profiles_select on public.profiles for select to authenticated
  using (id = (select auth.uid()) or private.shares_household(id));
create policy profiles_update on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- households: members read; admins update; owner deletes. Insert only via RPC.
create policy households_select on public.households for select to authenticated
  using (private.is_member(id));
create policy households_update on public.households for update to authenticated
  using (private.is_admin(id)) with check (private.is_admin(id));
create policy households_delete on public.households for delete to authenticated
  using (private.has_role(id, array['owner']::public.household_role[]));

-- members: members read the roster. All writes go through RPCs.
create policy members_select on public.household_members for select to authenticated
  using (private.is_member(household_id));

-- invitations: admins can list/revoke (hash is never selected by the client
-- because the column privilege is revoked below).
create policy invitations_select on public.household_invitations for select to authenticated
  using (private.is_admin(household_id));
create policy invitations_update on public.household_invitations for update to authenticated
  using (private.is_admin(household_id)) with check (private.is_admin(household_id));

create policy activity_select on public.activity for select to authenticated
  using (private.is_member(household_id));

-- Column privileges: lock down sensitive / server-managed columns.
revoke all on public.household_invitations from anon, authenticated;
grant select (id, household_id, role, email, created_by, expires_at, accepted_by, accepted_at, revoked_at, created_at)
  on public.household_invitations to authenticated;
grant update (revoked_at) on public.household_invitations to authenticated;

revoke all on public.household_members from anon, authenticated;
grant select on public.household_members to authenticated;

revoke all on public.households from anon, authenticated;
grant select, delete on public.households to authenticated;
grant update (name, kind, timezone) on public.households to authenticated;

revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (display_name, avatar_color, timezone, onboarded_at) on public.profiles to authenticated;

revoke all on public.activity from anon, authenticated;
grant select on public.activity to authenticated;

-- ---------------------------------------------------------------------------
-- RPCs
-- ---------------------------------------------------------------------------
create or replace function public.create_household(
  p_name text, p_kind public.household_kind default 'family', p_timezone text default 'UTC', p_title text default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_id uuid;
begin
  if v_uid is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  if (select count(*) from public.household_members where user_id = v_uid and role = 'owner') >= 5 then
    raise exception 'You can own at most 5 households' using errcode = 'P0001';
  end if;
  insert into public.households (name, kind, timezone, created_by)
  values (btrim(p_name), p_kind, coalesce(nullif(p_timezone, ''), 'UTC'), v_uid)
  returning id into v_id;
  insert into public.household_members (household_id, user_id, role, title)
  values (v_id, v_uid, 'owner', nullif(btrim(coalesce(p_title, '')), ''));
  perform private.log_activity(v_id, 'created', 'household', v_id, 'created the household');
  return v_id;
end $$;

-- Generates a human-friendly 12 char code (no ambiguous characters).
create or replace function private.generate_invite_code()
returns text language plpgsql volatile set search_path = '' as $$
declare
  v_alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v_bytes bytea := extensions.gen_random_bytes(12);
  v_code text := '';
begin
  for i in 0..11 loop
    v_code := v_code || substr(v_alphabet, (get_byte(v_bytes, i) % 31) + 1, 1);
  end loop;
  return v_code;
end $$;

create or replace function private.hash_code(p_code text)
returns bytea language sql immutable set search_path = '' as $$
  select extensions.digest(upper(regexp_replace(p_code, '[^A-Za-z0-9]', '', 'g')), 'sha256')
$$;

create or replace function public.create_invitation(
  p_household uuid, p_role public.household_role, p_email text default null
) returns table (invitation_id uuid, code text, expires_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  v_caller public.household_role := private.member_role(p_household);
  v_code text;
  v_inv public.household_invitations;
begin
  if v_caller is null or v_caller not in ('owner', 'admin') then
    raise exception 'Only household admins can invite members' using errcode = '42501';
  end if;
  if p_role = 'owner' then
    raise exception 'Cannot invite an owner' using errcode = '42501';
  end if;
  if p_role = 'admin' and v_caller <> 'owner' then
    raise exception 'Only the owner can invite administrators' using errcode = '42501';
  end if;
  if (select count(*) from public.household_invitations i
      where i.household_id = p_household and i.accepted_at is null and i.revoked_at is null and i.expires_at > now()) >= 20 then
    raise exception 'Too many active invitations' using errcode = 'P0001';
  end if;
  v_code := private.generate_invite_code();
  insert into public.household_invitations (household_id, role, token_hash, email, created_by)
  values (p_household, p_role, private.hash_code(v_code), nullif(lower(btrim(coalesce(p_email, ''))), ''), (select auth.uid()))
  returning * into v_inv;
  return query select v_inv.id, v_code, v_inv.expires_at;
end $$;

-- Lets an invitee preview where a code leads before accepting. Returns
-- nothing for an invalid code (no oracle beyond valid/invalid).
create or replace function public.preview_invitation(p_code text)
returns table (household_name text, role public.household_role, expires_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select h.name, i.role, i.expires_at
  from public.household_invitations i
  join public.households h on h.id = i.household_id
  where i.token_hash = private.hash_code(p_code)
    and i.accepted_at is null and i.revoked_at is null and i.expires_at > now()
    and (select auth.uid()) is not null
$$;

create or replace function public.accept_invitation(p_code text, p_title text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_inv public.household_invitations;
  v_email text;
begin
  if v_uid is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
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

create or replace function public.update_member(
  p_household uuid, p_user uuid, p_role public.household_role default null, p_title text default null
) returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_caller public.household_role := private.member_role(p_household);
  v_target public.household_role;
begin
  select role into v_target from public.household_members where household_id = p_household and user_id = p_user;
  if v_target is null then raise exception 'Member not found' using errcode = 'P0002'; end if;

  if p_role is not null and p_role <> v_target then
    if v_caller is null or v_caller not in ('owner', 'admin') then
      raise exception 'Only household admins can change roles' using errcode = '42501';
    end if;
    if p_user = v_uid then
      raise exception 'You cannot change your own role' using errcode = '42501';
    end if;
    if p_role = 'owner' or v_target = 'owner' then
      raise exception 'Use transfer_ownership to change the owner' using errcode = '42501';
    end if;
    if v_caller = 'admin' and (p_role = 'admin' or v_target = 'admin') then
      raise exception 'Only the owner can manage administrators' using errcode = '42501';
    end if;
    update public.household_members set role = p_role where household_id = p_household and user_id = p_user;
  end if;

  -- Title: members edit their own; admins edit anyone's.
  if p_title is not null then
    if p_user <> v_uid and (v_caller is null or v_caller not in ('owner', 'admin')) then
      raise exception 'Not allowed to edit this member' using errcode = '42501';
    end if;
    update public.household_members set title = nullif(btrim(p_title), '')
    where household_id = p_household and user_id = p_user;
  end if;
end $$;

create or replace function public.remove_member(p_household uuid, p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_caller public.household_role := private.member_role(p_household);
  v_target public.household_role;
begin
  select role into v_target from public.household_members where household_id = p_household and user_id = p_user;
  if v_target is null then raise exception 'Member not found' using errcode = 'P0002'; end if;
  if v_target = 'owner' then
    raise exception 'The owner cannot leave or be removed; transfer ownership or delete the household' using errcode = '42501';
  end if;
  if p_user <> v_uid then
    if v_caller is null or v_caller not in ('owner', 'admin') then
      raise exception 'Only household admins can remove members' using errcode = '42501';
    end if;
    if v_caller = 'admin' and v_target = 'admin' then
      raise exception 'Only the owner can remove administrators' using errcode = '42501';
    end if;
  end if;
  delete from public.household_members where household_id = p_household and user_id = p_user;
  perform private.log_activity(p_household, case when p_user = v_uid then 'left' else 'removed' end, 'member', p_user,
    case when p_user = v_uid then 'left the household' else 'removed a member' end);
end $$;

create or replace function public.transfer_ownership(p_household uuid, p_new_owner uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if not private.has_role(p_household, array['owner']::public.household_role[]) then
    raise exception 'Only the owner can transfer ownership' using errcode = '42501';
  end if;
  if p_new_owner = v_uid or not private.is_household_member(p_household, p_new_owner) then
    raise exception 'New owner must be another member' using errcode = 'P0001';
  end if;
  update public.household_members set role = 'admin' where household_id = p_household and user_id = v_uid;
  update public.household_members set role = 'owner' where household_id = p_household and user_id = p_new_owner;
end $$;

revoke execute on function public.create_household, public.create_invitation, public.preview_invitation,
  public.accept_invitation, public.update_member, public.remove_member, public.transfer_ownership from public, anon;
grant execute on function public.create_household, public.create_invitation, public.preview_invitation,
  public.accept_invitation, public.update_member, public.remove_member, public.transfer_ownership to authenticated;
