-- Family map: opt-in location sharing inside a household (like Find My).
--
-- Privacy model
--   * Nothing is shared until a person turns sharing on for a household; the
--     row exists only while sharing is on. Turning it off deletes the row, and
--     no location history is kept: each update overwrites the last one.
--   * "Approximate" sharing rounds coordinates to about 1 km in the database,
--     so exact positions never leave the phone.
--   * Only members of that household can read the row; helpers can share
--     their own location but cannot see the family's.
--   * Locations older than 7 days are hidden and purged.

create table public.member_locations (
  household_id uuid not null,
  user_id uuid not null,
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  accuracy_m real check (accuracy_m is null or accuracy_m between 0 and 100000),
  precise boolean not null default true,
  place text check (place is null or char_length(place) <= 80),
  updated_at timestamptz not null default now(),
  primary key (household_id, user_id),
  constraint member_locations_member_fk foreign key (household_id, user_id)
    references public.household_members (household_id, user_id) on delete cascade
);
create index member_locations_user_idx on public.member_locations (user_id);

alter table public.member_locations enable row level security;

create policy member_locations_select on public.member_locations for select to authenticated
  using (
    user_id = (select auth.uid())
    or (
      household_id in (select private.my_household_ids())
      and private.member_role(household_id) <> 'helper'
      and updated_at > now() - interval '7 days'
    )
  );
create policy member_locations_insert on public.member_locations for insert to authenticated
  with check (user_id = (select auth.uid()) and household_id in (select private.my_household_ids()));
create policy member_locations_update on public.member_locations for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and household_id in (select private.my_household_ids()));
create policy member_locations_delete on public.member_locations for delete to authenticated
  using (user_id = (select auth.uid()));

grant select, insert, update, delete on public.member_locations to authenticated;

create or replace function private.guard_member_location()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_rate('location', 30, 60);
  new.updated_at := now();
  if not new.precise then
    new.latitude := round(new.latitude::numeric, 2)::double precision;
    new.longitude := round(new.longitude::numeric, 2)::double precision;
    new.accuracy_m := greatest(coalesce(new.accuracy_m, 0), 1000);
  end if;
  new.place := nullif(btrim(new.place), '');
  return new;
end $$;

create trigger member_locations_guard before insert or update on public.member_locations
  for each row execute function private.guard_member_location();

-- Stale rows are purged whenever anyone in the household shares.
create or replace function private.purge_stale_locations()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.member_locations
  where household_id = new.household_id and updated_at < now() - interval '7 days';
  return null;
end $$;

create trigger member_locations_purge after insert on public.member_locations
  for each row execute function private.purge_stale_locations();

alter publication supabase_realtime add table public.member_locations;

-- Data export includes the person's current shared locations.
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
    'food_profile', (select to_jsonb(f) from public.food_profiles f where f.user_id = v_uid),
    'shared_locations', coalesce((select jsonb_agg(jsonb_build_object('household', h.name, 'latitude', l.latitude, 'longitude', l.longitude, 'precise', l.precise, 'place', l.place, 'updated_at', l.updated_at))
      from public.member_locations l join public.households h on h.id = l.household_id where l.user_id = v_uid), '[]'),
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
