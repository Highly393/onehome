-- Tidying up: people who leave a household, repeating tasks, leftover files
-- and limits.

-- ---------------------------------------------------------------------------
-- 1. Tasks of people who have left
-- ---------------------------------------------------------------------------
-- The assignee is only checked when it is set or changed, so a task that was
-- given to somebody who left can still be edited, ticked and re-assigned.
create or replace function private.validate_task()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.household_id <> old.household_id then
    raise exception 'household_id is immutable' using errcode = '42501';
  end if;
  if new.assignee_id is not null
     and (tg_op = 'INSERT' or new.assignee_id is distinct from old.assignee_id)
     and not private.is_household_member(new.household_id, new.assignee_id) then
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

create or replace function private.guard_task_update()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- Changes the database makes itself, such as handing a task back when its
  -- assignee leaves. An app's own update is always at depth 1.
  if pg_trigger_depth() > 1 then return new; end if;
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

-- Whoever leaves hands their open tasks back and takes no notifications along.
create function private.after_member_left()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- When the whole household goes, everything in it goes too.
  if not exists (select 1 from public.households h where h.id = old.household_id) then return null; end if;
  update public.tasks set assignee_id = null
  where household_id = old.household_id and assignee_id = old.user_id and status <> 'done';
  delete from public.notifications where household_id = old.household_id and user_id = old.user_id;
  return null;
end $$;
create trigger household_members_left after delete on public.household_members
  for each row execute function private.after_member_left();

update public.tasks t set assignee_id = null
where t.assignee_id is not null and t.status <> 'done'
  and not exists (select 1 from public.household_members m where m.household_id = t.household_id and m.user_id = t.assignee_id);
delete from public.notifications n
where not exists (select 1 from public.household_members m where m.household_id = n.household_id and m.user_id = n.user_id);

-- ---------------------------------------------------------------------------
-- 2. A repeating task makes its next copy once
-- ---------------------------------------------------------------------------
create table private.task_repeats (
  task_id uuid primary key references public.tasks (id) on delete cascade
);
alter table private.task_repeats enable row level security;
revoke all on private.task_repeats from public, anon, authenticated;
insert into private.task_repeats (task_id)
select id from public.tasks where status = 'done' and recurrence <> 'none';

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
        -- Unticking and ticking again must not add another copy.
        insert into private.task_repeats (task_id) values (new.id) on conflict do nothing;
        if found then
          v_next := coalesce(new.due_at, now()) + case new.recurrence
            when 'daily' then interval '1 day' when 'weekly' then interval '7 days'
            when 'monthly' then interval '1 month' else interval '1 year' end;
          -- Copies the text as it is: the next occurrence reads the same.
          insert into public.tasks (household_id, title, description, category, priority, assignee_id, due_at, recurrence, event_id, created_by, points)
          values (new.household_id, new.title, new.description, new.category, new.priority,
                  case when private.is_household_member(new.household_id, new.assignee_id) then new.assignee_id end,
                  v_next, new.recurrence, new.event_id, new.created_by, new.points);
        end if;
      end if;
    end if;
  end if;
  return null;
end $$;

-- ---------------------------------------------------------------------------
-- 3. Deleting needs a current membership
-- ---------------------------------------------------------------------------
alter policy events_delete on public.events
  using (private.is_member(household_id) and (created_by = (select auth.uid()) or private.is_admin(household_id)));
alter policy announcements_delete on public.announcements
  using (private.is_member(household_id) and (author_id = (select auth.uid()) or private.is_admin(household_id)));
alter policy library_delete on public.library_items
  using (private.is_member(household_id) and (created_by = (select auth.uid()) or private.is_admin(household_id)));
alter policy lists_delete on public.shopping_lists
  using (private.is_member(household_id) and (created_by = (select auth.uid()) or private.is_admin(household_id)));
alter policy items_delete on public.shopping_items
  using (private.is_member(household_id) and (created_by = (select auth.uid()) or private.is_adult(household_id)));
alter policy tasks_delete on public.tasks
  using (private.is_member(household_id) and (created_by = (select auth.uid()) or private.is_admin(household_id)));
alter policy reminders_delete on public.reminders
  using (private.is_member(household_id)
         and (created_by = (select auth.uid()) or (scope = 'household' and private.is_admin(household_id))));
alter policy event_members_delete on public.event_members
  using (exists (
    select 1 from public.events e
    where e.id = event_members.event_id and private.is_member(e.household_id)
      and (event_members.user_id = (select auth.uid()) or e.created_by = (select auth.uid()) or private.is_admin(e.household_id))));
alter policy messages_delete on public.messages
  using (sender_id = (select auth.uid()) and private.can_access_conversation(conversation_id));

-- ---------------------------------------------------------------------------
-- 4. Grants
-- ---------------------------------------------------------------------------
-- Only other database functions use these.
revoke execute on function
  private.send_push(uuid[], text, text, jsonb),
  private.notify(uuid, uuid, text, text, text, text),
  private.log_activity(uuid, text, text, uuid, text),
  private.check_rate(text, integer, integer),
  private.generate_invite_code(),
  private.hash_code(text)
from public, anon, authenticated;

-- The server sets the times of a message.
revoke insert on public.messages from authenticated;
grant insert (id, conversation_id, sender_id, body, reply_to, attachment_path, attachment_kind, attachment_meta)
  on public.messages to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Saved links are web addresses
-- ---------------------------------------------------------------------------
alter table public.library_items add constraint library_items_url_web
  check (url is null or url ~* '^https?://' or url like 'oh1.%') not valid;

-- ---------------------------------------------------------------------------
-- 6. Limits
-- ---------------------------------------------------------------------------
create or replace function private.check_rate(p_bucket text, p_max integer, p_seconds integer)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_count int;
begin
  if v_uid is null then return; end if; -- service / migration context
  -- One at a time per person and limit, so requests sent together all count.
  perform pg_advisory_xact_lock(hashtextextended('rate:' || v_uid || ':' || p_bucket, 0));
  delete from private.rate_events
  where user_id = v_uid and bucket = p_bucket and at < now() - make_interval(secs => p_seconds);
  select count(*) into v_count from private.rate_events where user_id = v_uid and bucket = p_bucket;
  if v_count >= p_max then
    raise exception 'You are doing that too quickly. Please wait a moment and try again.' using errcode = 'P0429';
  end if;
  insert into private.rate_events (user_id, bucket) values (v_uid, p_bucket);
end $$;

-- 300 files an hour, and 2 GB in total per person.
create or replace function private.may_upload()
returns boolean language sql stable security definer set search_path = '' as $$
  select count(*) filter (where o.created_at > now() - interval '1 hour') < 300
     and coalesce(sum((o.metadata ->> 'size')::bigint), 0) < 2147483648
  from storage.objects o
  where o.owner_id = (select auth.uid())::text;
$$;

-- ---------------------------------------------------------------------------
-- 7. Files of a deleted household
-- ---------------------------------------------------------------------------
-- Files can only be removed through the storage service, and the rows that say
-- who may do that go with the household. So the database keeps a list for the
-- person who deleted it, and their app removes the files.
create table private.leftover_files (
  bucket text not null,
  name text not null,
  user_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (bucket, name)
);
create index leftover_files_user on private.leftover_files (user_id);
alter table private.leftover_files enable row level security;
revoke all on private.leftover_files from public, anon, authenticated;

create function private.before_household_delete()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is not null then
    insert into private.leftover_files (bucket, name, user_id)
    select o.bucket_id, o.name, v_uid from storage.objects o
    where (o.bucket_id in ('family-memories', 'library-files') and split_part(o.name, '/', 1) = old.id::text)
       or (o.bucket_id = 'chat-media' and split_part(o.name, '/', 1) in (
             select c.id::text from public.conversations c where c.household_id = old.id))
    on conflict do nothing;
  end if;
  return old;
end $$;
create trigger households_leftover_files before delete on public.households
  for each row execute function private.before_household_delete();

create function private.is_my_leftover_file(p_bucket text, p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from private.leftover_files f
    where f.bucket = p_bucket and f.name = p_name and f.user_id = (select auth.uid()));
$$;
revoke execute on function private.is_my_leftover_file(text, text) from public, anon;
grant execute on function private.is_my_leftover_file(text, text) to authenticated;

create policy leftover_files_read on storage.objects for select to authenticated
  using (private.is_my_leftover_file(bucket_id, name));
create policy leftover_files_delete on storage.objects for delete to authenticated
  using (private.is_my_leftover_file(bucket_id, name));

-- Files that are still there. Finished ones drop off the list.
create function public.my_leftover_files()
returns table (bucket text, name text)
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  delete from private.leftover_files f
  where f.user_id = (select auth.uid())
    and not exists (select 1 from storage.objects o where o.bucket_id = f.bucket and o.name = f.name);
  return query select f.bucket, f.name from private.leftover_files f
    where f.user_id = (select auth.uid()) order by f.bucket, f.name limit 1000;
end $$;
revoke execute on function public.my_leftover_files() from public, anon;
grant execute on function public.my_leftover_files() to authenticated;
