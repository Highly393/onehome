-- Bring back the family key, with secret words to get in.
--
-- Phones encrypt what families write before sending it (see migration 11).
-- What changes from last time: the family key is also stored here locked with
-- the family's secret words, so a new member or new phone types the words and
-- gets in at once, without waiting for another phone to be online.
--
-- Apply this together with the app and web release: older versions save
-- readable text, which is refused from here on. Rows that are readable today
-- stay as they are until a family phone opens the app and encrypts them.

create table public.household_key_locks (
  household_id uuid primary key references public.households (id) on delete cascade,
  version int not null check (version between 1 and 100000),
  -- Every key version, sealed with a key made (scrypt) from the secret words.
  locked text not null check (char_length(locked) <= 20000 and locked ~ '^[A-Za-z0-9+/]+={0,2}$'),
  updated_by uuid references auth.users (id) on delete set null default auth.uid(),
  updated_at timestamptz not null default now()
);
alter table public.household_key_locks enable row level security;
revoke all on public.household_key_locks from anon, authenticated;
grant select, insert, update on public.household_key_locks to authenticated;

create policy key_locks_select on public.household_key_locks for select to authenticated
  using (household_id in (select private.my_household_ids()));
create policy key_locks_insert on public.household_key_locks for insert to authenticated
  with check (household_id in (select private.my_household_ids()) and updated_by = (select auth.uid())
              and private.can_share_key(household_id, version));
create policy key_locks_update on public.household_key_locks for update to authenticated
  using (household_id in (select private.my_household_ids()))
  with check (household_id in (select private.my_household_ids()) and updated_by = (select auth.uid())
              and private.can_share_key(household_id, version));

-- A member who typed the secret words saves their own copy of the key. A wrong
-- value here only affects the person who wrote it.
create policy household_keys_join on public.household_keys for insert to authenticated
  with check (user_id = (select auth.uid()) and wrapped_by = (select auth.uid())
              and private.is_member(household_id)
              and exists (select 1 from public.household_key_locks l
                          where l.household_id = household_keys.household_id and l.version >= household_keys.version));

-- ---------------------------------------------------------------------------
-- Readable text is refused again
-- ---------------------------------------------------------------------------
drop trigger events_readable on public.events;
drop trigger tasks_readable on public.tasks;
drop trigger shopping_lists_readable on public.shopping_lists;
drop trigger shopping_items_readable on public.shopping_items;
drop trigger reminders_readable on public.reminders;
drop trigger announcements_readable on public.announcements;
drop trigger messages_readable on public.messages;
drop trigger library_items_readable on public.library_items;
drop trigger meal_plans_readable on public.meal_plans;
drop trigger memories_readable on public.memories;
drop function private.stay_readable();

create or replace function private.require_sealed()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_new jsonb := to_jsonb(new);
  v_old jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) else '{}'::jsonb end;
  v_col text;
begin
  -- Copies the server makes itself (the next repeat of an older task) keep the
  -- text they were copied from.
  if pg_trigger_depth() > 1 then
    return new;
  end if;
  foreach v_col in array tg_argv loop
    if v_new ->> v_col is not null
       and (tg_op = 'INSERT' or (v_new -> v_col) is distinct from (v_old -> v_col))
       and not private.is_sealed(v_new ->> v_col) then
      raise exception 'Content must be encrypted on the device before saving (%.%)', tg_table_name, v_col
        using errcode = '22023', hint = 'Update the app to the latest version.';
    end if;
  end loop;
  return new;
end $$;
create trigger events_sealed before insert or update on public.events
  for each row execute function private.require_sealed('title', 'description', 'location');
create trigger tasks_sealed before insert or update on public.tasks
  for each row execute function private.require_sealed('title', 'description', 'category');
create trigger shopping_lists_sealed before insert or update on public.shopping_lists
  for each row execute function private.require_sealed('name');
create trigger shopping_items_sealed before insert or update on public.shopping_items
  for each row execute function private.require_sealed('name', 'quantity', 'category', 'note');
create trigger reminders_sealed before insert or update on public.reminders
  for each row execute function private.require_sealed('title', 'notes');
create trigger announcements_sealed before insert or update on public.announcements
  for each row execute function private.require_sealed('title', 'body');
create trigger messages_sealed before insert or update on public.messages
  for each row execute function private.require_sealed('body');
create trigger library_items_sealed before insert or update on public.library_items
  for each row execute function private.require_sealed('title', 'body', 'url', 'file_meta');
create trigger meal_plans_sealed before insert or update on public.meal_plans
  for each row execute function private.require_sealed('recipe_id');
create trigger meal_options_sealed before insert or update on public.meal_options
  for each row execute function private.require_sealed('recipe_id');
create trigger memories_sealed before insert or update on public.memories
  for each row execute function private.require_sealed('title', 'note', 'place');
create trigger rewards_sealed before insert or update on public.rewards
  for each row execute function private.require_sealed('title');
create trigger point_entries_sealed before insert or update on public.point_entries
  for each row execute function private.require_sealed('note');

-- ---------------------------------------------------------------------------
-- Locations and food profiles are sealed again. Readable positions are dropped;
-- phones send a sealed one the next time they open.
-- ---------------------------------------------------------------------------
delete from public.member_locations where sealed is null;

create or replace function private.guard_member_location()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_rate('location', 30, 60);
  new.updated_at := now();
  if new.sealed is null then
    raise exception 'Location must be encrypted on the device' using errcode = '22023',
      hint = 'Update the app to the latest version.';
  end if;
  -- Exact or approximate is decided (and rounded) on the phone before sealing.
  new.latitude := 0;
  new.longitude := 0;
  new.accuracy_m := null;
  new.place := null;
  return new;
end $$;

create or replace function private.guard_food_profile()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.updated_at := now();
  if new.sealed is null then
    raise exception 'Food profile must be encrypted on the device' using errcode = '22023',
      hint = 'Update the app to the latest version.';
  end if;
  -- Plaintext columns are emptied; everything is inside the sealed value.
  new.cuisines := '{}';
  new.diet := 'any';
  new.halal := false;
  new.allergies := '{}';
  new.health := '{}';
  new.weight_kg := null;
  new.goal := null;
  return new;
end $$;
