-- Family memories: key moments (a trip, an outing, a birthday) with photos,
-- shared only inside the family.
--
-- Privacy model
--   * Titles, notes and places are encrypted on the phone with the family key,
--     like everything else; the database rejects readable text.
--   * Photos are encrypted on the phone before upload. The private
--     'family-memories' bucket only ever holds ciphertext, in a folder per
--     household and memory: <household id>/<memory id>/<file>.
--   * Only family can see memories: owner, admin, adult, teen and child.
--     Helpers (nannies, cleaners) share schedules and lists but not family
--     photos.
--   * Whoever posted a memory can edit or delete it; parents/admins can delete
--     anything. Deleting an account deletes the memories that person posted.

create or replace function private.is_family(p_household uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.has_role(p_household, array['owner', 'admin', 'adult', 'teen', 'child']::public.household_role[])
$$;
grant execute on function private.is_family to authenticated;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.memories (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  -- Encrypted (oh1.<version>.<base64>); limits fit ciphertext of 120 / 2000 / 200 characters.
  title text not null check (char_length(title) between 1 and 1000),
  note text check (note is null or char_length(note) <= 11000),
  place text check (place is null or char_length(place) <= 1200),
  happened_on date not null default current_date check (happened_on between date '1900-01-01' and current_date + 1),
  created_by uuid not null references auth.users (id) on delete cascade default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index memories_household_idx on public.memories (household_id, happened_on desc, created_at desc);
create index memories_created_by_idx on public.memories (created_by);
create trigger memories_touch before update on public.memories
  for each row execute function private.touch_updated_at();
create trigger memories_sealed before insert or update on public.memories
  for each row execute function private.require_sealed('title', 'note', 'place');
create trigger throttle_memories before insert on public.memories
  for each row execute function private.throttle('content', '200', '60');

create table public.memory_photos (
  id uuid primary key default gen_random_uuid(),
  memory_id uuid not null references public.memories (id) on delete cascade,
  household_id uuid not null references public.households (id) on delete cascade,
  path text not null unique check (char_length(path) <= 300),
  -- Family key version the file was encrypted with.
  key_version int not null check (key_version > 0),
  width int check (width is null or width between 1 and 20000),
  height int check (height is null or height between 1 and 20000),
  position smallint not null default 0 check (position between 0 and 29),
  created_by uuid not null references auth.users (id) on delete cascade default auth.uid(),
  created_at timestamptz not null default now()
);
create index memory_photos_memory_idx on public.memory_photos (memory_id, position);
create index memory_photos_household_idx on public.memory_photos (household_id);
create index memory_photos_created_by_idx on public.memory_photos (created_by);
create trigger throttle_memory_photos before insert on public.memory_photos
  for each row execute function private.throttle('memory_photos', '120', '60');

create table public.memory_hearts (
  memory_id uuid not null references public.memories (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  created_at timestamptz not null default now(),
  primary key (memory_id, user_id)
);
create index memory_hearts_user_idx on public.memory_hearts (user_id);

-- A photo must sit in its memory's household and folder, and a memory holds
-- at most 30 photos.
create or replace function private.validate_memory_photo()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_household uuid;
begin
  select m.household_id into v_household from public.memories m where m.id = new.memory_id;
  if v_household is null or v_household <> new.household_id then
    raise exception 'Photo does not belong to this memory' using errcode = '42501';
  end if;
  if new.path not like new.household_id::text || '/' || new.memory_id::text || '/%' then
    raise exception 'Photo is not in this memory''s folder' using errcode = '42501';
  end if;
  if (select count(*) from public.memory_photos p where p.memory_id = new.memory_id) >= 30 then
    raise exception 'A memory can hold up to 30 photos' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger memory_photos_validate before insert on public.memory_photos
  for each row execute function private.validate_memory_photo();

-- ---------------------------------------------------------------------------
-- Access
-- ---------------------------------------------------------------------------
alter table public.memories enable row level security;
alter table public.memory_photos enable row level security;
alter table public.memory_hearts enable row level security;

revoke all on public.memories, public.memory_photos, public.memory_hearts from anon, authenticated;
grant select, insert, delete on public.memories, public.memory_photos to authenticated;
grant update (title, note, place, happened_on) on public.memories to authenticated;
grant select, insert, delete on public.memory_hearts to authenticated;

create policy memories_select on public.memories for select to authenticated
  using ((select private.is_family(household_id)));
create policy memories_insert on public.memories for insert to authenticated
  with check (created_by = (select auth.uid()) and (select private.is_family(household_id)));
create policy memories_update on public.memories for update to authenticated
  using (created_by = (select auth.uid()) and (select private.is_family(household_id)))
  with check (created_by = (select auth.uid()) and (select private.is_family(household_id)));
create policy memories_delete on public.memories for delete to authenticated
  using ((created_by = (select auth.uid()) and (select private.is_family(household_id)))
         or (select private.is_admin(household_id)));

create policy memory_photos_select on public.memory_photos for select to authenticated
  using ((select private.is_family(household_id)));
-- Only the person who posted a memory adds photos to it.
create policy memory_photos_insert on public.memory_photos for insert to authenticated
  with check (created_by = (select auth.uid()) and (select private.is_family(household_id))
    and exists (select 1 from public.memories m where m.id = memory_id and m.created_by = (select auth.uid())));
create policy memory_photos_delete on public.memory_photos for delete to authenticated
  using ((created_by = (select auth.uid()) and (select private.is_family(household_id)))
         or (select private.is_admin(household_id)));

create policy memory_hearts_select on public.memory_hearts for select to authenticated
  using (exists (select 1 from public.memories m where m.id = memory_id and private.is_family(m.household_id)));
create policy memory_hearts_insert on public.memory_hearts for insert to authenticated
  with check (user_id = (select auth.uid())
    and exists (select 1 from public.memories m where m.id = memory_id and private.is_family(m.household_id)));
create policy memory_hearts_delete on public.memory_hearts for delete to authenticated
  using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Storage: private bucket that only accepts encrypted bytes
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('family-memories', 'family-memories', false, 15728640, array['application/octet-stream'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- First folder of a path as a household id, or null if it isn't one.
create or replace function private.memory_folder_household(p_name text)
returns uuid language plpgsql immutable set search_path = '' as $$
begin
  return split_part(p_name, '/', 1)::uuid;
exception when others then
  return null;
end $$;

create or replace function private.can_read_memory_file(p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(private.is_family(private.memory_folder_household(p_name)), false)
$$;

-- Uploads go into a memory the caller posted, inside its household folder.
create or replace function private.can_upload_memory_file(p_name text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare
  v_household uuid := private.memory_folder_household(p_name);
  v_memory uuid;
begin
  if v_household is null or not private.is_family(v_household) then return false; end if;
  begin
    v_memory := split_part(p_name, '/', 2)::uuid;
  exception when others then
    return false;
  end;
  return exists (select 1 from public.memories m
                 where m.id = v_memory and m.household_id = v_household and m.created_by = (select auth.uid()));
end $$;

create or replace function private.can_delete_memory_file(p_name text, p_owner text)
returns boolean language sql stable security definer set search_path = '' as $$
  select (p_owner = (select auth.uid())::text and coalesce(private.is_family(private.memory_folder_household(p_name)), false))
      or coalesce(private.is_admin(private.memory_folder_household(p_name)), false)
$$;
grant execute on function private.can_read_memory_file, private.can_upload_memory_file,
  private.can_delete_memory_file, private.memory_folder_household to authenticated;

create policy family_memories_read on storage.objects for select to authenticated
  using (bucket_id = 'family-memories' and private.can_read_memory_file(name));
create policy family_memories_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'family-memories' and owner_id = (select auth.uid())::text
    and private.can_upload_memory_file(name));
create policy family_memories_delete on storage.objects for delete to authenticated
  using (bucket_id = 'family-memories' and private.can_delete_memory_file(name, owner_id));

-- Storage files can only be removed through the Storage API, so the app
-- removes a memory's files before the memory. These list what to remove.
create or replace function public.my_memory_photo_paths()
returns setof text language sql stable security definer set search_path = '' as $$
  select name from storage.objects where bucket_id = 'family-memories' and owner_id = (select auth.uid())::text
$$;
revoke execute on function public.my_memory_photo_paths from public, anon;
grant execute on function public.my_memory_photo_paths to authenticated;

-- ---------------------------------------------------------------------------
-- Notifications: family hears about a new memory (never its content).
-- ---------------------------------------------------------------------------
alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('task', 'event', 'announcement', 'reminder', 'member', 'memory'));

alter table public.notification_preferences add column memories boolean not null default true;
grant update (memories) on public.notification_preferences to authenticated;

create or replace function private.notify(
  p_household uuid, p_user uuid, p_kind text, p_title text, p_body text, p_link text
) returns void language plpgsql security definer set search_path = '' as $$
declare
  v_enabled boolean;
begin
  if p_user is null or p_user = (select auth.uid()) then return; end if;
  if not private.is_household_member(p_household, p_user) then return; end if;
  select case p_kind
           when 'task' then np.tasks when 'event' then np.events
           when 'announcement' then np.announcements when 'reminder' then np.reminders
           when 'memory' then np.memories
           else true end
    into v_enabled
  from public.notification_preferences np where np.user_id = p_user;
  if coalesce(v_enabled, true) then
    insert into public.notifications (household_id, user_id, kind, title, body, link)
    values (p_household, p_user, p_kind, left(p_title, 120), left(p_body, 300), p_link);
  end if;
end $$;

create or replace function private.after_memory_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  r record;
  v_name text;
begin
  select p.display_name into v_name from public.profiles p where p.id = new.created_by;
  perform private.log_activity(new.household_id, 'posted', 'memory', new.id, 'shared a memory');
  for r in select m.user_id from public.household_members m
           where m.household_id = new.household_id and m.role <> 'helper' loop
    perform private.notify(new.household_id, r.user_id, 'memory', 'New family memory',
      coalesce(v_name, 'Someone') || ' shared a memory', '/memories/' || new.id);
  end loop;
  return null;
end $$;
create trigger memories_after_insert after insert on public.memories
  for each row execute function private.after_memory_insert();

-- ---------------------------------------------------------------------------
-- Realtime and data export
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.memories, public.memory_photos, public.memory_hearts;
  end if;
end $$;

do $$
declare v_def text;
begin
  select pg_get_functiondef('public.export_my_data'::regproc) into v_def;
  if position('memories_posted' in v_def) = 0 then
    v_def := replace(v_def, $r$'library_items'$r$,
      $r$'memories_posted', coalesce((select jsonb_agg(jsonb_build_object('title', x.title, 'note', x.note, 'place', x.place, 'happened_on', x.happened_on, 'household_id', x.household_id, 'photos', (select count(*) from public.memory_photos p where p.memory_id = x.id), 'created_at', x.created_at)) from public.memories x where x.created_by = v_uid), '[]'),
    'library_items'$r$);
    execute v_def;
  end if;
end $$;
