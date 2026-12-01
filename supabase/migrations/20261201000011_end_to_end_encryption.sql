-- End-to-end encryption.
--
-- Goal: the people running the server (including the project owner) cannot
-- read what families write. Phones encrypt content before it is sent and
-- decrypt it after it arrives; the database only ever stores ciphertext.
--
-- Keys
--   * Every person has an X25519 key pair made on their phone. The public key
--     lives in user_keys; the private key never leaves the phone except as a
--     backup locked with the person's recovery key (which only they hold).
--   * Every household has a symmetric family key (XChaCha20-Poly1305). Each
--     member gets their own copy, wrapped to their public key, in
--     household_keys. The server can't unwrap any of them.
--   * When someone leaves, the household is marked for a new key version so
--     anything written afterwards is unreadable to them; their copies of old
--     versions are deleted with their membership.
--
-- Ciphertext format for text columns:  oh1.<key version>.<base64>
-- The server enforces that new or changed content is in that format, so a
-- buggy or outdated app can't quietly write plaintext.
--
-- What stays readable to the server (needed to route and schedule things):
-- names of people and households, membership and roles, dates and times,
-- who is assigned, done/not-done flags, categories that are fixed choices,
-- and ids. See docs/SECURITY.md.

-- ---------------------------------------------------------------------------
-- Public keys and recovery backups
-- ---------------------------------------------------------------------------
create table public.user_keys (
  user_id uuid primary key references auth.users (id) on delete cascade default auth.uid(),
  public_key text not null check (public_key ~ '^[A-Za-z0-9+/]{43}=$'),
  -- Private key sealed with the person's recovery key. Useless without it.
  backup text check (backup is null or (char_length(backup) <= 200 and backup ~ '^[A-Za-z0-9+/]+={0,2}$')),
  updated_at timestamptz not null default now()
);

alter table public.user_keys enable row level security;
revoke all on public.user_keys from anon, authenticated;
grant select, insert, update, delete on public.user_keys to authenticated;

-- Anyone may read the public key of people they share a household with; only
-- the owner can read their own backup (column grants below, plus my_key_backup()).
create policy user_keys_select on public.user_keys for select to authenticated
  using (user_id = (select auth.uid()) or private.shares_household(user_id));
create policy user_keys_insert on public.user_keys for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy user_keys_update on public.user_keys for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy user_keys_delete on public.user_keys for delete to authenticated
  using (user_id = (select auth.uid()));

-- Others never need someone's backup, so hide it from them.
revoke select on public.user_keys from authenticated;
grant select (user_id, public_key, updated_at) on public.user_keys to authenticated;

create or replace function public.my_key_backup()
returns text language sql stable security definer set search_path = '' as $$
  select backup from public.user_keys where user_id = (select auth.uid())
$$;
revoke execute on function public.my_key_backup from public, anon;
grant execute on function public.my_key_backup to authenticated;

-- ---------------------------------------------------------------------------
-- Family keys
-- ---------------------------------------------------------------------------
create table public.household_key_versions (
  household_id uuid not null references public.households (id) on delete cascade,
  version int not null check (version between 1 and 100000),
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  primary key (household_id, version)
);

create table public.household_keys (
  household_id uuid not null,
  version int not null,
  user_id uuid not null,
  wrapped text not null check (char_length(wrapped) <= 400 and wrapped ~ '^[A-Za-z0-9+/]+={0,2}$'),
  wrapped_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  primary key (household_id, version, user_id),
  foreign key (household_id, version) references public.household_key_versions (household_id, version) on delete cascade,
  -- Leaving a household deletes your copies of its keys.
  foreign key (household_id, user_id) references public.household_members (household_id, user_id) on delete cascade
);
create index household_keys_user_idx on public.household_keys (user_id);

alter table public.households add column key_rotation_needed boolean not null default false;
grant select (key_rotation_needed) on public.households to authenticated;

alter table public.household_key_versions enable row level security;
alter table public.household_keys enable row level security;
revoke all on public.household_key_versions, public.household_keys from anon, authenticated;
grant select, insert on public.household_key_versions to authenticated;
grant select, insert, delete on public.household_keys to authenticated;

create policy key_versions_select on public.household_key_versions for select to authenticated
  using (household_id in (select private.my_household_ids()));
create policy key_versions_insert on public.household_key_versions for insert to authenticated
  with check (household_id in (select private.my_household_ids()) and created_by = (select auth.uid()));

-- True if the caller holds (or just created) this key version.
create or replace function private.can_share_key(p_household uuid, p_version int)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.household_keys k
                 where k.household_id = p_household and k.version = p_version and k.user_id = (select auth.uid()))
      or exists (select 1 from public.household_key_versions v
                 where v.household_id = p_household and v.version = p_version and v.created_by = (select auth.uid()))
$$;
grant execute on function private.can_share_key to authenticated;

-- You only ever see your own wrapped copies.
create policy household_keys_select on public.household_keys for select to authenticated
  using (user_id = (select auth.uid()));
-- You can hand a copy to a fellow member if you hold that version yourself
-- (or just created it). Copies can't be overwritten, only added.
create policy household_keys_insert on public.household_keys for insert to authenticated
  with check (
    wrapped_by = (select auth.uid())
    and household_id in (select private.my_household_ids())
    and private.is_household_member(household_id, user_id)
    and private.can_share_key(household_id, version)
  );
create policy household_keys_delete on public.household_keys for delete to authenticated
  using (user_id = (select auth.uid()));

-- Versions go up one at a time; a new version clears the rotation flag.
create or replace function private.guard_key_version()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_max int;
begin
  perform private.check_rate('keys', 30, 60);
  select coalesce(max(version), 0) into v_max from public.household_key_versions where household_id = new.household_id;
  if new.version <> v_max + 1 then
    raise exception 'Key version must be %', v_max + 1 using errcode = '23505';
  end if;
  update public.households set key_rotation_needed = false where id = new.household_id;
  return new;
end $$;
create trigger household_key_versions_guard before insert on public.household_key_versions
  for each row execute function private.guard_key_version();

-- Someone left: future content must use a key they never had.
create or replace function private.flag_key_rotation()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.households set key_rotation_needed = true
  where id = old.household_id
    and exists (select 1 from public.household_key_versions v where v.household_id = old.household_id);
  return null;
end $$;
create trigger household_members_rotate after delete on public.household_members
  for each row execute function private.flag_key_rotation();

-- A new key pair (e.g. "start fresh" on a new phone) makes old copies
-- unopenable, so drop them; family members' phones re-share automatically.
create or replace function private.after_user_key_change()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.updated_at := now();
  if tg_op = 'UPDATE' and new.public_key is distinct from old.public_key then
    delete from public.household_keys where user_id = new.user_id;
  end if;
  return new;
end $$;
create trigger user_keys_change before insert or update on public.user_keys
  for each row execute function private.after_user_key_change();

-- Members (with a key pair) who are missing a copy of a key version the
-- caller holds. Phones use this to share the family key automatically.
create or replace function public.members_missing_key(p_household uuid)
returns table (user_id uuid, version int, public_key text)
language sql stable security definer set search_path = '' as $$
  select m.user_id, mine.version, uk.public_key
  from public.household_members m
  join public.user_keys uk on uk.user_id = m.user_id
  join public.household_keys mine on mine.household_id = p_household and mine.user_id = (select auth.uid())
  where m.household_id = p_household
    and private.is_member(p_household)
    and not exists (select 1 from public.household_keys k
                    where k.household_id = p_household and k.version = mine.version and k.user_id = m.user_id)
$$;
revoke execute on function public.members_missing_key from public, anon;
grant execute on function public.members_missing_key to authenticated;

-- ---------------------------------------------------------------------------
-- Ciphertext enforcement
-- ---------------------------------------------------------------------------
create or replace function private.is_sealed(p text)
returns boolean language sql immutable set search_path = '' as $$
  select p ~ '^oh1\.[0-9]{1,6}\.[A-Za-z0-9+/]+={0,2}$'
$$;

-- Trigger arguments are the column names that must hold ciphertext.
create or replace function private.require_sealed()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_new jsonb := to_jsonb(new);
  v_old jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) else '{}'::jsonb end;
  v_col text;
begin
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

-- Ciphertext is longer than the text it hides; replace length limits with
-- ones sized for ciphertext of the original limits (4 bytes per character,
-- base64, overhead). Non-empty checks move to the app.
alter table public.events
  drop constraint events_title_check, drop constraint events_description_check, drop constraint events_location_check,
  add constraint events_title_check check (char_length(title) between 1 and 1000),
  add constraint events_description_check check (description is null or char_length(description) <= 11000),
  add constraint events_location_check check (location is null or char_length(location) <= 1200);
alter table public.tasks
  drop constraint tasks_title_check, drop constraint tasks_description_check, drop constraint tasks_category_check,
  add constraint tasks_title_check check (char_length(title) between 1 and 1000),
  add constraint tasks_description_check check (description is null or char_length(description) <= 11000),
  add constraint tasks_category_check check (category is null or char_length(category) <= 400);
alter table public.shopping_lists
  drop constraint shopping_lists_name_check,
  add constraint shopping_lists_name_check check (char_length(name) between 1 and 600);
alter table public.shopping_items
  drop constraint shopping_items_name_check, drop constraint shopping_items_quantity_check,
  drop constraint shopping_items_category_check, drop constraint shopping_items_note_check,
  add constraint shopping_items_name_check check (char_length(name) between 1 and 1000),
  add constraint shopping_items_quantity_check check (quantity is null or char_length(quantity) <= 300),
  add constraint shopping_items_category_check check (category is null or char_length(category) <= 400),
  add constraint shopping_items_note_check check (note is null or char_length(note) <= 1800);
alter table public.reminders
  drop constraint reminders_title_check, drop constraint reminders_notes_check,
  add constraint reminders_title_check check (char_length(title) between 1 and 1000),
  add constraint reminders_notes_check check (notes is null or char_length(notes) <= 5600);
alter table public.announcements
  drop constraint announcements_title_check, drop constraint announcements_body_check,
  add constraint announcements_title_check check (char_length(title) between 1 and 1000),
  add constraint announcements_body_check check (char_length(body) between 1 and 22000);
alter table public.messages
  drop constraint messages_content_check,
  add constraint messages_content_check check (
    (body is null or char_length(body) <= 22000)
    and (char_length(coalesce(body, '')) >= 1 or attachment_path is not null)
    and ((attachment_path is null) = (attachment_kind is null)));
alter table public.library_items
  drop constraint library_items_title_check, drop constraint library_items_body_check, drop constraint library_items_url_check,
  add constraint library_items_title_check check (char_length(title) between 1 and 1000),
  add constraint library_items_body_check check (body is null or char_length(body) <= 54000),
  -- The app only opens https links; it checks that before encrypting.
  add constraint library_items_url_check check (url is null or char_length(url) <= 11000);
alter table public.meal_plans
  drop constraint meal_plans_recipe_id_check,
  add constraint meal_plans_recipe_id_check check (recipe_id ~ '^[a-z0-9_]{2,60}$' or (char_length(recipe_id) <= 400 and private.is_sealed(recipe_id)));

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
  for each row execute function private.require_sealed('title', 'body', 'url');
create trigger meal_plans_sealed before insert or update on public.meal_plans
  for each row execute function private.require_sealed('recipe_id');

-- ---------------------------------------------------------------------------
-- Locations: the coordinates travel sealed; plaintext columns stay zero.
-- ---------------------------------------------------------------------------
delete from public.member_locations;
alter table public.member_locations
  add column sealed text check (sealed is null or (char_length(sealed) <= 1200 and private.is_sealed(sealed)));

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

-- ---------------------------------------------------------------------------
-- Food profiles: sealed with the person's own key (not even family can read
-- them). Anonymous, family-key-sealed rules feed the meal planner instead.
-- ---------------------------------------------------------------------------
alter table public.food_profiles
  add column sealed text check (sealed is null or (char_length(sealed) <= 4000 and sealed ~ '^oh1\.s\.[A-Za-z0-9+/]+={0,2}$'));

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

create table public.food_rule_shares (
  household_id uuid not null,
  user_id uuid not null default auth.uid(),
  sealed text not null check (char_length(sealed) <= 4000 and private.is_sealed(sealed)),
  updated_at timestamptz not null default now(),
  primary key (household_id, user_id),
  foreign key (household_id, user_id) references public.household_members (household_id, user_id) on delete cascade
);
create index food_rule_shares_user_idx on public.food_rule_shares (user_id);
alter table public.food_rule_shares enable row level security;
revoke all on public.food_rule_shares from anon, authenticated;
-- Members read the sealed rules without learning whose they are.
grant select (household_id, sealed) on public.food_rule_shares to authenticated;
create policy food_rule_shares_select on public.food_rule_shares for select to authenticated
  using (household_id in (select private.my_household_ids()));

create or replace function public.set_food_rules(p_household uuid, p_sealed text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid());
begin
  if not private.is_member(p_household) then
    raise exception 'Not a member of this household' using errcode = '42501';
  end if;
  perform private.check_rate('content', 200, 60);
  if p_sealed is null then
    delete from public.food_rule_shares where household_id = p_household and user_id = v_uid;
  else
    insert into public.food_rule_shares (household_id, user_id, sealed) values (p_household, v_uid, p_sealed)
    on conflict (household_id, user_id) do update set sealed = excluded.sealed, updated_at = now();
  end if;
end $$;
revoke execute on function public.set_food_rules from public, anon;
grant execute on function public.set_food_rules to authenticated;

-- The server can no longer compute the rules (it can't read profiles).
drop function public.household_food_rules(uuid);

-- ---------------------------------------------------------------------------
-- Chat media: phones upload encrypted bytes.
-- ---------------------------------------------------------------------------
update storage.buckets
set allowed_mime_types = array_append(array_remove(allowed_mime_types, 'application/octet-stream'), 'application/octet-stream')
where id = 'chat-media';

grant update (body, edited_at) on public.messages to authenticated;

-- ---------------------------------------------------------------------------
-- Activity, notifications and push no longer quote content.
-- ---------------------------------------------------------------------------
create or replace function private.after_task_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_next timestamptz;
begin
  if tg_op = 'INSERT' then
    perform private.log_activity(new.household_id, 'created', 'task', new.id, 'added a task');
    perform private.notify(new.household_id, new.assignee_id, 'task', 'New task for you', null, '/task/' || new.id);
  elsif tg_op = 'UPDATE' then
    if new.assignee_id is distinct from old.assignee_id then
      perform private.notify(new.household_id, new.assignee_id, 'task', 'Task assigned to you', null, '/task/' || new.id);
    end if;
    if new.status = 'done' and old.status <> 'done' then
      perform private.log_activity(new.household_id, 'completed', 'task', new.id, 'completed a task');
      perform private.notify(new.household_id, new.created_by, 'task', 'Task completed', null, '/task/' || new.id);
      if new.recurrence <> 'none' then
        v_next := coalesce(new.due_at, now()) + case new.recurrence
          when 'daily' then interval '1 day' when 'weekly' then interval '7 days'
          when 'monthly' then interval '1 month' else interval '1 year' end;
        -- Copies the ciphertext as-is: the next occurrence reads the same.
        insert into public.tasks (household_id, title, description, category, priority, assignee_id, due_at, recurrence, event_id, created_by)
        values (new.household_id, new.title, new.description, new.category, new.priority, new.assignee_id, v_next, new.recurrence, new.event_id, new.created_by);
      end if;
    end if;
  end if;
  return null;
end $$;

create or replace function private.after_event_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.log_activity(new.household_id, 'created', 'event', new.id, 'scheduled an event');
  return null;
end $$;

create or replace function private.after_event_member_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.notify(new.household_id, new.user_id, 'event', 'You were added to an event', null, '/event/' || new.event_id);
  return null;
end $$;

create or replace function private.after_announcement_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  perform private.log_activity(new.household_id, 'posted', 'announcement', new.id, 'posted an announcement');
  for r in select user_id from public.household_members where household_id = new.household_id loop
    perform private.notify(new.household_id, r.user_id, 'announcement',
      case when new.is_important then 'Important announcement' else 'New announcement' end, null, '/announcement/' || new.id);
  end loop;
  return null;
end $$;

create or replace function private.after_list_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.log_activity(new.household_id, 'created', 'list', new.id, 'created a list');
  return null;
end $$;

create or replace function private.after_reminder_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  if new.scope = 'household' then
    for r in select user_id from public.household_members where household_id = new.household_id loop
      perform private.notify(new.household_id, r.user_id, 'reminder', 'New household reminder', null, '/reminders');
    end loop;
  end if;
  return null;
end $$;

create or replace function private.push_message()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_conv public.conversations;
  v_sender text;
  v_household text;
  v_preview text;
  v_users uuid[];
begin
  select * into v_conv from public.conversations where id = new.conversation_id;
  select display_name into v_sender from public.profiles where id = new.sender_id;
  select name into v_household from public.households where id = v_conv.household_id;
  -- The server can't read messages, so pushes never contain them.
  v_preview := case
    when new.attachment_kind = 'image' then '📷 Photo'
    when new.attachment_kind = 'audio' then '🎤 Voice message'
    else 'New message' end;

  select array_agg(m.user_id) into v_users
  from public.household_members m
  left join public.notification_preferences p on p.user_id = m.user_id
  where m.household_id = v_conv.household_id
    and m.user_id <> coalesce(new.sender_id, '00000000-0000-0000-0000-000000000000')
    and (v_conv.kind = 'household' or exists (
      select 1 from public.conversation_members cm where cm.conversation_id = v_conv.id and cm.user_id = m.user_id))
    and coalesce(p.chat, true);

  if v_users is not null then
    perform private.send_push(v_users,
      case when v_conv.kind = 'household' then coalesce(v_sender, 'Someone') || ' · ' || coalesce(v_household, 'Family chat')
           else coalesce(v_sender, 'New message') end,
      v_preview, jsonb_build_object('link', '/chat/' || v_conv.id, 'conversation', v_conv.id));
  end if;
  return null;
end $$;

-- Scrub content already quoted in the feed and notifications.
update public.activity set summary = case
    when verb = 'created' and entity_type = 'task' then 'added a task'
    when verb = 'completed' and entity_type = 'task' then 'completed a task'
    when verb = 'created' and entity_type = 'event' then 'scheduled an event'
    when verb = 'posted' and entity_type = 'announcement' then 'posted an announcement'
    when verb = 'created' and entity_type = 'list' then 'created a list'
    else summary end
where entity_type in ('task', 'event', 'announcement', 'list');
update public.notifications set
  title = case when kind = 'announcement' then
            case when title like 'Important: %' then 'Important announcement' else 'New announcement' end
          else title end,
  body = null
where kind in ('task', 'event', 'announcement', 'reminder');

-- ---------------------------------------------------------------------------
-- Realtime: phones react to key changes.
-- ---------------------------------------------------------------------------
alter publication supabase_realtime add table public.household_keys, public.household_key_versions, public.household_members;

-- ---------------------------------------------------------------------------
-- Data export includes your key material (public key only) and food rules.
-- ---------------------------------------------------------------------------
do $$
declare v_def text;
begin
  select pg_get_functiondef('public.export_my_data'::regproc) into v_def;
  if position('user_keys' in v_def) = 0 then
    v_def := replace(v_def, $r$'shared_locations'$r$,
      $r$'encryption', (select jsonb_build_object('public_key', k.public_key, 'updated_at', k.updated_at) from public.user_keys k where k.user_id = (select auth.uid())),
    'shared_locations'$r$);
    execute v_def;
  end if;
end $$;
