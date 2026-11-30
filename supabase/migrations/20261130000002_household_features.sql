-- OneHome features: calendar, tasks, lists, reminders, announcements,
-- notifications. Features are connected through triggers: assigning a task or
-- an event attendee notifies that member and writes to the activity feed.

create type public.event_category as enum ('general', 'birthday', 'appointment', 'school', 'work', 'social', 'travel', 'holiday');
create type public.recurrence_rule as enum ('none', 'daily', 'weekly', 'monthly', 'yearly');
create type public.task_priority as enum ('low', 'normal', 'high', 'urgent');
create type public.task_status as enum ('open', 'done');
create type public.list_kind as enum ('grocery', 'household', 'custom');
create type public.reminder_scope as enum ('personal', 'household');

-- Role groups used by policies.
create or replace function private.can_contribute(p_household uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.has_role(p_household, array['owner', 'admin', 'adult', 'teen']::public.household_role[])
$$;
create or replace function private.is_adult(p_household uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.has_role(p_household, array['owner', 'admin', 'adult']::public.household_role[])
$$;
grant execute on function private.can_contribute, private.is_adult to authenticated;

-- ---------------------------------------------------------------------------
-- Notifications + preferences
-- ---------------------------------------------------------------------------
create table public.notification_preferences (
  user_id uuid primary key references auth.users (id) on delete cascade,
  tasks boolean not null default true,
  events boolean not null default true,
  announcements boolean not null default true,
  reminders boolean not null default true,
  updated_at timestamptz not null default now()
);
create trigger notification_preferences_touch before update on public.notification_preferences
  for each row execute function private.touch_updated_at();

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('task', 'event', 'announcement', 'reminder', 'member')),
  title text not null check (char_length(title) <= 120),
  body text check (body is null or char_length(body) <= 300),
  link text check (link is null or char_length(link) <= 200),
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);
create index notifications_unread_idx on public.notifications (user_id) where read_at is null;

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
           else true end
    into v_enabled
  from public.notification_preferences np where np.user_id = p_user;
  if coalesce(v_enabled, true) then
    insert into public.notifications (household_id, user_id, kind, title, body, link)
    values (p_household, p_user, p_kind, left(p_title, 120), left(p_body, 300), p_link);
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Events
-- ---------------------------------------------------------------------------
create table public.events (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 120),
  description text check (description is null or char_length(description) <= 2000),
  location text check (location is null or char_length(location) <= 200),
  category public.event_category not null default 'general',
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  all_day boolean not null default false,
  recurrence public.recurrence_rule not null default 'none',
  recurrence_until date,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint events_time_order check (ends_at >= starts_at),
  constraint events_max_length check (ends_at - starts_at <= interval '31 days')
);
create index events_household_start_idx on public.events (household_id, starts_at);
create index events_recurring_idx on public.events (household_id) where recurrence <> 'none';
create trigger events_touch before update on public.events
  for each row execute function private.touch_updated_at();

create table public.event_members (
  event_id uuid not null references public.events (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  household_id uuid not null references public.households (id) on delete cascade,
  primary key (event_id, user_id)
);
create index event_members_user_idx on public.event_members (user_id);

-- ---------------------------------------------------------------------------
-- Tasks
-- ---------------------------------------------------------------------------
create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 120),
  description text check (description is null or char_length(description) <= 2000),
  category text check (category is null or char_length(category) <= 40),
  priority public.task_priority not null default 'normal',
  status public.task_status not null default 'open',
  assignee_id uuid references auth.users (id) on delete set null,
  due_at timestamptz,
  recurrence public.recurrence_rule not null default 'none',
  event_id uuid references public.events (id) on delete set null,
  completed_at timestamptz,
  completed_by uuid references auth.users (id) on delete set null,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index tasks_household_status_due_idx on public.tasks (household_id, status, due_at);
create index tasks_assignee_idx on public.tasks (assignee_id) where status = 'open';
create index tasks_event_idx on public.tasks (event_id);
create trigger tasks_touch before update on public.tasks
  for each row execute function private.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Shopping / household lists
-- ---------------------------------------------------------------------------
create table public.shopping_lists (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  kind public.list_kind not null default 'grocery',
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index shopping_lists_household_idx on public.shopping_lists (household_id);
create trigger shopping_lists_touch before update on public.shopping_lists
  for each row execute function private.touch_updated_at();

create table public.shopping_items (
  id uuid primary key default gen_random_uuid(),
  list_id uuid not null references public.shopping_lists (id) on delete cascade,
  household_id uuid not null references public.households (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  quantity text check (quantity is null or char_length(quantity) <= 30),
  category text check (category is null or char_length(category) <= 40),
  note text check (note is null or char_length(note) <= 300),
  is_done boolean not null default false,
  done_by uuid references auth.users (id) on delete set null,
  done_at timestamptz,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index shopping_items_list_idx on public.shopping_items (list_id, is_done, created_at);
create index shopping_items_household_idx on public.shopping_items (household_id);
create trigger shopping_items_touch before update on public.shopping_items
  for each row execute function private.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Reminders
-- ---------------------------------------------------------------------------
create table public.reminders (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  created_by uuid not null references auth.users (id) on delete cascade default auth.uid(),
  scope public.reminder_scope not null default 'personal',
  title text not null check (char_length(btrim(title)) between 1 and 120),
  notes text check (notes is null or char_length(notes) <= 1000),
  remind_at timestamptz not null,
  event_id uuid references public.events (id) on delete cascade,
  task_id uuid references public.tasks (id) on delete cascade,
  is_done boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint reminders_single_target check (event_id is null or task_id is null)
);
create index reminders_household_time_idx on public.reminders (household_id, remind_at) where not is_done;
create index reminders_creator_idx on public.reminders (created_by);
create trigger reminders_touch before update on public.reminders
  for each row execute function private.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Announcements
-- ---------------------------------------------------------------------------
create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  author_id uuid references auth.users (id) on delete set null default auth.uid(),
  title text not null check (char_length(btrim(title)) between 1 and 120),
  body text not null check (char_length(btrim(body)) between 1 and 4000),
  is_important boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index announcements_household_idx on public.announcements (household_id, created_at desc);
create trigger announcements_touch before update on public.announcements
  for each row execute function private.touch_updated_at();

create table public.announcement_reads (
  announcement_id uuid not null references public.announcements (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  read_at timestamptz not null default now(),
  primary key (announcement_id, user_id)
);

-- ---------------------------------------------------------------------------
-- Integrity triggers (backend validation; never trust the client)
-- ---------------------------------------------------------------------------
create or replace function private.validate_task()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.household_id <> old.household_id then
    raise exception 'household_id is immutable' using errcode = '42501';
  end if;
  if new.assignee_id is not null and not private.is_household_member(new.household_id, new.assignee_id) then
    raise exception 'Assignee must be a household member' using errcode = '23514';
  end if;
  if new.event_id is not null and not exists (
    select 1 from public.events e where e.id = new.event_id and e.household_id = new.household_id) then
    raise exception 'Linked event must belong to the same household' using errcode = '23514';
  end if;
  if new.status = 'done' and (tg_op = 'INSERT' or old.status <> 'done') then
    new.completed_at := now();
    new.completed_by := (select auth.uid());
  elsif new.status = 'open' then
    new.completed_at := null;
    new.completed_by := null;
  end if;
  return new;
end $$;
create trigger tasks_validate before insert or update on public.tasks
  for each row execute function private.validate_task();

create or replace function private.validate_event()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.household_id <> old.household_id then
    raise exception 'household_id is immutable' using errcode = '42501';
  end if;
  if new.recurrence = 'none' then new.recurrence_until := null; end if;
  return new;
end $$;
create trigger events_validate before insert or update on public.events
  for each row execute function private.validate_event();

create or replace function private.validate_event_member()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  select e.household_id into new.household_id from public.events e where e.id = new.event_id;
  if not private.is_household_member(new.household_id, new.user_id) then
    raise exception 'Attendee must be a household member' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger event_members_validate before insert on public.event_members
  for each row execute function private.validate_event_member();

create or replace function private.validate_shopping_item()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  select l.household_id into new.household_id from public.shopping_lists l where l.id = new.list_id;
  if new.household_id is null then
    raise exception 'List not found' using errcode = '23503';
  end if;
  if tg_op = 'UPDATE' and new.household_id <> old.household_id then
    raise exception 'Items cannot move between households' using errcode = '42501';
  end if;
  if new.is_done and (tg_op = 'INSERT' or not old.is_done) then
    new.done_at := now(); new.done_by := (select auth.uid());
  elsif not new.is_done then
    new.done_at := null; new.done_by := null;
  end if;
  return new;
end $$;
create trigger shopping_items_validate before insert or update on public.shopping_items
  for each row execute function private.validate_shopping_item();

create or replace function private.validate_reminder()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and (new.household_id <> old.household_id or new.created_by <> old.created_by) then
    raise exception 'Reminder ownership is immutable' using errcode = '42501';
  end if;
  if new.event_id is not null and not exists (
    select 1 from public.events e where e.id = new.event_id and e.household_id = new.household_id) then
    raise exception 'Linked event must belong to the same household' using errcode = '23514';
  end if;
  if new.task_id is not null and not exists (
    select 1 from public.tasks t where t.id = new.task_id and t.household_id = new.household_id) then
    raise exception 'Linked task must belong to the same household' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger reminders_validate before insert or update on public.reminders
  for each row execute function private.validate_reminder();

create or replace function private.validate_announcement()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and (new.household_id <> old.household_id or new.author_id is distinct from old.author_id) then
    raise exception 'Announcement ownership is immutable' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger announcements_validate before insert or update on public.announcements
  for each row execute function private.validate_announcement();

-- ---------------------------------------------------------------------------
-- Connectivity triggers: activity feed, notifications, recurring tasks
-- ---------------------------------------------------------------------------
create or replace function private.after_task_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_next timestamptz;
begin
  if tg_op = 'INSERT' then
    perform private.log_activity(new.household_id, 'created', 'task', new.id, 'added task “' || new.title || '”');
    perform private.notify(new.household_id, new.assignee_id, 'task', 'New task for you', new.title, '/task/' || new.id);
  elsif tg_op = 'UPDATE' then
    if new.assignee_id is distinct from old.assignee_id then
      perform private.notify(new.household_id, new.assignee_id, 'task', 'Task assigned to you', new.title, '/task/' || new.id);
    end if;
    if new.status = 'done' and old.status <> 'done' then
      perform private.log_activity(new.household_id, 'completed', 'task', new.id, 'completed “' || new.title || '”');
      perform private.notify(new.household_id, new.created_by, 'task', 'Task completed', new.title, '/task/' || new.id);
      -- Recurring tasks spawn their next occurrence once completed.
      if new.recurrence <> 'none' then
        v_next := coalesce(new.due_at, now()) + case new.recurrence
          when 'daily' then interval '1 day' when 'weekly' then interval '7 days'
          when 'monthly' then interval '1 month' else interval '1 year' end;
        insert into public.tasks (household_id, title, description, category, priority, assignee_id, due_at, recurrence, event_id, created_by)
        values (new.household_id, new.title, new.description, new.category, new.priority, new.assignee_id, v_next, new.recurrence, new.event_id, new.created_by);
      end if;
    end if;
  end if;
  return null;
end $$;
create trigger tasks_after after insert or update on public.tasks
  for each row execute function private.after_task_change();

create or replace function private.after_event_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.log_activity(new.household_id, 'created', 'event', new.id, 'scheduled “' || new.title || '”');
  return null;
end $$;
create trigger events_after_insert after insert on public.events
  for each row execute function private.after_event_insert();

create or replace function private.after_event_member_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_title text;
begin
  select title into v_title from public.events where id = new.event_id;
  perform private.notify(new.household_id, new.user_id, 'event', 'You were added to an event', v_title, '/event/' || new.event_id);
  return null;
end $$;
create trigger event_members_after_insert after insert on public.event_members
  for each row execute function private.after_event_member_insert();

create or replace function private.after_announcement_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  perform private.log_activity(new.household_id, 'posted', 'announcement', new.id, 'posted “' || new.title || '”');
  for r in select user_id from public.household_members where household_id = new.household_id loop
    perform private.notify(new.household_id, r.user_id, 'announcement',
      case when new.is_important then 'Important: ' else '' end || new.title, left(new.body, 140), '/announcement/' || new.id);
  end loop;
  return null;
end $$;
create trigger announcements_after_insert after insert on public.announcements
  for each row execute function private.after_announcement_insert();

create or replace function private.after_list_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.log_activity(new.household_id, 'created', 'list', new.id, 'created list “' || new.name || '”');
  return null;
end $$;
create trigger shopping_lists_after_insert after insert on public.shopping_lists
  for each row execute function private.after_list_insert();

create or replace function private.after_reminder_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  if new.scope = 'household' then
    for r in select user_id from public.household_members where household_id = new.household_id loop
      perform private.notify(new.household_id, r.user_id, 'reminder', 'New household reminder', new.title, '/reminders');
    end loop;
  end if;
  return null;
end $$;
create trigger reminders_after_insert after insert on public.reminders
  for each row execute function private.after_reminder_insert();

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.notification_preferences enable row level security;
alter table public.notifications enable row level security;
alter table public.events enable row level security;
alter table public.event_members enable row level security;
alter table public.tasks enable row level security;
alter table public.shopping_lists enable row level security;
alter table public.shopping_items enable row level security;
alter table public.reminders enable row level security;
alter table public.announcements enable row level security;
alter table public.announcement_reads enable row level security;

revoke all on public.notification_preferences, public.notifications, public.events, public.event_members,
  public.tasks, public.shopping_lists, public.shopping_items, public.reminders, public.announcements,
  public.announcement_reads from anon;

-- Preferences: own row only.
create policy prefs_all on public.notification_preferences for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Notifications: read own, mark own read, delete own. Inserted only by triggers.
revoke insert, update on public.notifications from authenticated;
grant update (read_at) on public.notifications to authenticated;
create policy notifications_select on public.notifications for select to authenticated
  using (user_id = (select auth.uid()));
create policy notifications_update on public.notifications for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy notifications_delete on public.notifications for delete to authenticated
  using (user_id = (select auth.uid()));

-- Events: all members read; owner/admin/adult/teen create; creator or admin edit/delete.
create policy events_select on public.events for select to authenticated
  using (private.is_member(household_id));
create policy events_insert on public.events for insert to authenticated
  with check (private.can_contribute(household_id) and created_by = (select auth.uid()));
create policy events_update on public.events for update to authenticated
  using (created_by = (select auth.uid()) or private.is_admin(household_id))
  with check (private.is_member(household_id));
create policy events_delete on public.events for delete to authenticated
  using (created_by = (select auth.uid()) or private.is_admin(household_id));

create policy event_members_select on public.event_members for select to authenticated
  using (private.is_member(household_id));
create policy event_members_write on public.event_members for insert to authenticated
  with check (exists (select 1 from public.events e where e.id = event_id
    and (e.created_by = (select auth.uid()) or private.is_admin(e.household_id))));
create policy event_members_delete on public.event_members for delete to authenticated
  using (user_id = (select auth.uid()) or exists (select 1 from public.events e where e.id = event_id
    and (e.created_by = (select auth.uid()) or private.is_admin(e.household_id))));

-- Tasks: members read. Contributors create; teens may only assign to themselves.
-- Update: creator, assignee, or adults. Delete: creator or admin.
create policy tasks_select on public.tasks for select to authenticated
  using (private.is_member(household_id));
create policy tasks_insert on public.tasks for insert to authenticated
  with check (
    created_by = (select auth.uid()) and (
      private.is_adult(household_id)
      or (private.has_role(household_id, array['teen']::public.household_role[])
          and (assignee_id is null or assignee_id = (select auth.uid())))
    ));
create policy tasks_update on public.tasks for update to authenticated
  using (private.is_member(household_id) and (
    created_by = (select auth.uid()) or assignee_id = (select auth.uid()) or private.is_adult(household_id)))
  with check (private.is_member(household_id) and (
    created_by = (select auth.uid()) or assignee_id = (select auth.uid()) or private.is_adult(household_id)));
create policy tasks_delete on public.tasks for delete to authenticated
  using (created_by = (select auth.uid()) or private.is_admin(household_id));

-- Children/helpers may only change status on tasks assigned to them.
create or replace function private.guard_task_update()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if private.is_adult(new.household_id) or old.created_by = (select auth.uid()) then
    if private.has_role(new.household_id, array['teen']::public.household_role[])
       and new.assignee_id is distinct from old.assignee_id
       and new.assignee_id is not null and new.assignee_id <> (select auth.uid()) then
      raise exception 'Teens can only assign tasks to themselves' using errcode = '42501';
    end if;
    return new;
  end if;
  -- Assignee who is not an adult and not the creator: status only.
  if (new.title, new.description, new.category, new.priority, new.assignee_id, new.due_at, new.recurrence, new.event_id)
     is distinct from
     (old.title, old.description, old.category, old.priority, old.assignee_id, old.due_at, old.recurrence, old.event_id) then
    raise exception 'You can only mark this task complete' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger tasks_guard before update on public.tasks
  for each row execute function private.guard_task_update();

-- Lists: members read; everyone except children creates lists; creator/adults edit/delete.
create policy lists_select on public.shopping_lists for select to authenticated
  using (private.is_member(household_id));
create policy lists_insert on public.shopping_lists for insert to authenticated
  with check (created_by = (select auth.uid())
    and private.has_role(household_id, array['owner', 'admin', 'adult', 'teen', 'helper']::public.household_role[]));
create policy lists_update on public.shopping_lists for update to authenticated
  using (created_by = (select auth.uid()) or private.is_adult(household_id))
  with check (private.is_member(household_id));
create policy lists_delete on public.shopping_lists for delete to authenticated
  using (created_by = (select auth.uid()) or private.is_admin(household_id));

-- Items: every member can add, tick and edit items; creator/adults delete.
create policy items_select on public.shopping_items for select to authenticated
  using (private.is_member(household_id));
create policy items_insert on public.shopping_items for insert to authenticated
  with check (private.is_member(household_id) and created_by = (select auth.uid()));
create policy items_update on public.shopping_items for update to authenticated
  using (private.is_member(household_id)) with check (private.is_member(household_id));
create policy items_delete on public.shopping_items for delete to authenticated
  using (created_by = (select auth.uid()) or private.is_adult(household_id));

-- Reminders: personal ones are private to their creator; household ones are
-- visible to members and created by contributors.
create policy reminders_select on public.reminders for select to authenticated
  using (private.is_member(household_id) and (created_by = (select auth.uid()) or scope = 'household'));
create policy reminders_insert on public.reminders for insert to authenticated
  with check (created_by = (select auth.uid()) and private.is_member(household_id)
    and (scope = 'personal' or private.can_contribute(household_id)));
create policy reminders_update on public.reminders for update to authenticated
  using (created_by = (select auth.uid()) or (scope = 'household' and private.is_admin(household_id)))
  with check (private.is_member(household_id) and (scope = 'personal' or private.can_contribute(household_id) or private.is_admin(household_id)));
create policy reminders_delete on public.reminders for delete to authenticated
  using (created_by = (select auth.uid()) or (scope = 'household' and private.is_admin(household_id)));

-- Announcements: members read; adults publish; author or admin edit/delete.
create policy announcements_select on public.announcements for select to authenticated
  using (private.is_member(household_id));
create policy announcements_insert on public.announcements for insert to authenticated
  with check (author_id = (select auth.uid()) and private.is_adult(household_id));
create policy announcements_update on public.announcements for update to authenticated
  using (author_id = (select auth.uid()) or private.is_admin(household_id))
  with check (private.is_member(household_id));
create policy announcements_delete on public.announcements for delete to authenticated
  using (author_id = (select auth.uid()) or private.is_admin(household_id));

create policy reads_select on public.announcement_reads for select to authenticated
  using (exists (select 1 from public.announcements a where a.id = announcement_id and private.is_member(a.household_id)));
create policy reads_insert on public.announcement_reads for insert to authenticated
  with check (user_id = (select auth.uid())
    and exists (select 1 from public.announcements a where a.id = announcement_id and private.is_member(a.household_id)));

-- Server-managed columns are not client-writable. Column grants only take
-- effect once the table-level UPDATE grant is removed.
revoke update on public.tasks, public.shopping_items, public.events, public.shopping_lists,
  public.reminders, public.announcements, public.announcement_reads, public.event_members from authenticated;
grant update (title, description, category, priority, status, assignee_id, due_at, recurrence, event_id)
  on public.tasks to authenticated;
grant update (name, quantity, category, note, is_done) on public.shopping_items to authenticated;
grant update (title, description, location, category, starts_at, ends_at, all_day, recurrence, recurrence_until)
  on public.events to authenticated;
grant update (name, kind, archived_at) on public.shopping_lists to authenticated;
grant update (scope, title, notes, remind_at, event_id, task_id, is_done) on public.reminders to authenticated;
grant update (title, body, is_important) on public.announcements to authenticated;
revoke delete on public.announcement_reads from authenticated;

-- Dashboard summary in one round trip.
create or replace function public.household_dashboard(p_household uuid)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_result jsonb;
begin
  if not private.is_member(p_household) then
    raise exception 'Not a member of this household' using errcode = '42501';
  end if;
  select jsonb_build_object(
    'open_tasks', (select count(*) from public.tasks where household_id = p_household and status = 'open'),
    'my_open_tasks', (select count(*) from public.tasks where household_id = p_household and status = 'open' and assignee_id = v_uid),
    'overdue_tasks', (select count(*) from public.tasks where household_id = p_household and status = 'open' and due_at < now()),
    'open_items', (select count(*) from public.shopping_items i join public.shopping_lists l on l.id = i.list_id
                   where i.household_id = p_household and not i.is_done and l.archived_at is null),
    'unread_notifications', (select count(*) from public.notifications where user_id = v_uid and household_id = p_household and read_at is null),
    'unread_announcements', (select count(*) from public.announcements a where a.household_id = p_household
                              and not exists (select 1 from public.announcement_reads r where r.announcement_id = a.id and r.user_id = v_uid))
  ) into v_result;
  return v_result;
end $$;
revoke execute on function public.household_dashboard from public, anon;
grant execute on function public.household_dashboard to authenticated;

-- Realtime for collaborative surfaces (RLS still applies to subscribers).
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.shopping_items, public.tasks, public.events,
      public.announcements, public.notifications;
  end if;
end $$;
