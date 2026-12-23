-- Remove the family key.
--
-- Phones used to encrypt what families wrote with a key only they held, and the
-- database refused anything readable (migration 11). A phone without the key
-- couldn't send or save anything until another family phone came online, and
-- some families lost the key altogether. From here on content is saved as it
-- is written, and who can read it is decided by the access rules (row-level
-- security), which don't change.
--
-- What this does to rows that are already there: nothing. Encrypted values stay
-- exactly as they are and are opened by phones that still hold the key. A value
-- becomes readable when somebody edits it. The key tables stay for the same
-- reason; drop them once no "oh1." values are left.
--
-- Apply this before the app update goes out. Older versions keep working and
-- keep saving encrypted content until they update; the one thing they can't do
-- is change the text of an item that a newer version saved.

-- ---------------------------------------------------------------------------
-- Text: stop requiring encryption
-- ---------------------------------------------------------------------------
-- An older app encrypts every readable row it finds when it opens. That would
-- lock new content away from people without a key, so once a value is readable
-- it can't be turned back into an encrypted one. Trigger arguments are the
-- column names.
create or replace function private.stay_readable()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_new jsonb := to_jsonb(new);
  v_old jsonb := to_jsonb(old);
  v_col text;
begin
  foreach v_col in array tg_argv loop
    if private.is_sealed(v_new ->> v_col) and not private.is_sealed(v_old ->> v_col) then
      raise exception 'Content is no longer encrypted on the phone (%.%)', tg_table_name, v_col
        using errcode = '22023', hint = 'Update the app to the latest version.';
    end if;
  end loop;
  return new;
end $$;

drop trigger events_sealed on public.events;
drop trigger tasks_sealed on public.tasks;
drop trigger shopping_lists_sealed on public.shopping_lists;
drop trigger shopping_items_sealed on public.shopping_items;
drop trigger reminders_sealed on public.reminders;
drop trigger announcements_sealed on public.announcements;
drop trigger messages_sealed on public.messages;
drop trigger library_items_sealed on public.library_items;
drop trigger meal_plans_sealed on public.meal_plans;
drop trigger memories_sealed on public.memories;
drop function private.require_sealed();

create trigger events_readable before update on public.events
  for each row execute function private.stay_readable('title', 'description', 'location');
create trigger tasks_readable before update on public.tasks
  for each row execute function private.stay_readable('title', 'description', 'category');
create trigger shopping_lists_readable before update on public.shopping_lists
  for each row execute function private.stay_readable('name');
create trigger shopping_items_readable before update on public.shopping_items
  for each row execute function private.stay_readable('name', 'quantity', 'category', 'note');
create trigger reminders_readable before update on public.reminders
  for each row execute function private.stay_readable('title', 'notes');
create trigger announcements_readable before update on public.announcements
  for each row execute function private.stay_readable('title', 'body');
create trigger messages_readable before update on public.messages
  for each row execute function private.stay_readable('body');
create trigger library_items_readable before update on public.library_items
  for each row execute function private.stay_readable('title', 'body', 'url', 'file_meta');
create trigger meal_plans_readable before update on public.meal_plans
  for each row execute function private.stay_readable('recipe_id');
create trigger memories_readable before update on public.memories
  for each row execute function private.stay_readable('title', 'note', 'place');

-- ---------------------------------------------------------------------------
-- Rewards, bonus notes and meal votes
-- ---------------------------------------------------------------------------
alter table public.rewards
  drop constraint rewards_title_check,
  add constraint rewards_title_check check (char_length(title) between 1 and 1000);
alter table public.reward_claims
  drop constraint reward_claims_title_check,
  add constraint reward_claims_title_check check (char_length(title) between 1 and 1000);
alter table public.point_entries
  drop constraint point_entries_note_check,
  add constraint point_entries_note_check check (note is null or char_length(note) <= 2000);
-- The same rule as meal_plans.recipe_id: a recipe id, or an older encrypted one.
alter table public.meal_options
  drop constraint meal_options_recipe_id_check,
  add constraint meal_options_recipe_id_check check (recipe_id ~ '^[a-z0-9_]{2,60}$' or (char_length(recipe_id) <= 400 and private.is_sealed(recipe_id)));

create or replace function public.give_points(p_household uuid, p_user uuid, p_amount int, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if not private.is_adult(p_household) then
    raise exception 'Only a parent or adult can give points' using errcode = '42501';
  end if;
  if p_user = v_uid then
    raise exception 'Someone else needs to give you points' using errcode = '42501';
  end if;
  if not private.is_household_member(p_household, p_user) then
    raise exception 'That person isn’t in this household' using errcode = 'P0002';
  end if;
  if p_amount is null or p_amount = 0 or p_amount not between -1000 and 1000 then
    raise exception 'Choose between 1 and 1000 points' using errcode = '23514';
  end if;
  perform private.check_rate('points', 30, 60);
  insert into public.point_entries (household_id, user_id, kind, amount, approved, note, decided_by, decided_at)
  values (p_household, p_user, 'bonus', p_amount, true, p_note, v_uid, now());
  perform private.notify(p_household, p_user, 'task',
    case when p_amount > 0 then 'You got ' || p_amount || ' bonus points' else 'Your points changed' end, null, '/rewards');
end $$;

-- ---------------------------------------------------------------------------
-- Files: a key version is only set on older, encrypted files
-- ---------------------------------------------------------------------------
alter table public.memory_photos alter column key_version drop not null;
alter table public.library_items
  drop constraint library_items_file_key_check,
  add constraint library_items_file_key_check check (file_key_version is null or (file_path is not null and file_key_version > 0));

-- ---------------------------------------------------------------------------
-- Family map: positions go back to their own columns
-- ---------------------------------------------------------------------------
create or replace function private.guard_member_location()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_rate('location', 30, 60);
  new.updated_at := now();
  if new.sealed is not null then
    -- An older app: the position is inside the encrypted value.
    new.latitude := 0;
    new.longitude := 0;
    new.accuracy_m := null;
    new.place := null;
    return new;
  end if;
  -- The phone already rounds an approximate position; this makes sure of it.
  if not new.precise then
    new.latitude := round(new.latitude::numeric, 2)::double precision;
    new.longitude := round(new.longitude::numeric, 2)::double precision;
    new.accuracy_m := greatest(coalesce(new.accuracy_m, 0), 1000);
  end if;
  new.place := nullif(btrim(new.place), '');
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- Food profiles: readable only by their owner, as before (row-level security)
-- ---------------------------------------------------------------------------
create or replace function private.guard_food_profile()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.updated_at := now();
  if new.sealed is not null then
    -- An older app: everything is inside the encrypted value.
    new.cuisines := '{}';
    new.diet := 'any';
    new.halal := false;
    new.allergies := '{}';
    new.health := '{}';
    new.weight_kg := null;
    new.goal := null;
    return new;
  end if;
  -- Data minimisation: no weight for children and teens.
  if exists (
    select 1 from public.household_members m
    where m.user_id = new.user_id and m.role in ('teen', 'child')
  ) then
    new.weight_kg := null;
  end if;
  return new;
end $$;

-- The planner's anonymous rules. The column keeps its name so older apps still
-- work; it now holds plain JSON, and still never says whose rules they are.
alter table public.food_rule_shares
  drop constraint food_rule_shares_sealed_check,
  add constraint food_rule_shares_sealed_check check (char_length(sealed) <= 4000 and (private.is_sealed(sealed) or sealed is json object));
