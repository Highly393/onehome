-- Fixes found by testing before release:
--  1. Deleting an account failed for anyone who had posted an announcement.
--  2. A removed or demoted admin could rejoin with a code they made earlier.
--  3. "Download my data" kept returning a household's content after leaving it.
--  4. Ticking a task on and off flooded the family with notifications.
--  5. Outsiders could probe who belongs to a household.
--  6. Unticking or sending back a repeating chore left two copies of it, and
--     doing one late asked for every missed day.
--  7. New and deleted lists, reminders and library items did not show up live.

CREATE OR REPLACE FUNCTION private.validate_announcement()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  -- Changes the database makes itself, such as forgetting the author when they
  -- delete their account.
  if pg_trigger_depth() > 1 then return new; end if;
  if tg_op = 'UPDATE' and (new.household_id <> old.household_id or new.author_id is distinct from old.author_id) then
    raise exception 'Announcement ownership is immutable' using errcode = '42501';
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION private.after_member_left()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  -- When the whole household goes, everything in it goes too.
  if not exists (select 1 from public.households h where h.id = old.household_id) then return null; end if;
  update public.tasks set assignee_id = null
  where household_id = old.household_id and assignee_id = old.user_id and status <> 'done';
  delete from public.notifications where household_id = old.household_id and user_id = old.user_id;
  -- "Seen by 4 of 5" counts the people who are here now.
  delete from public.announcement_reads r using public.announcements a
  where a.id = r.announcement_id and a.household_id = old.household_id and r.user_id = old.user_id;
  -- Codes they made must not let them, or anyone they passed them to, back in.
  update public.household_invitations set revoked_at = now()
  where household_id = old.household_id and created_by = old.user_id
    and accepted_at is null and revoked_at is null;
  return null;
end $function$;

create or replace function private.after_admin_demoted()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.household_invitations set revoked_at = now()
  where household_id = new.household_id and created_by = new.user_id
    and accepted_at is null and revoked_at is null;
  return null;
end $$;
create trigger household_members_demoted after update of role on public.household_members
  for each row when (old.role in ('owner', 'admin') and new.role not in ('owner', 'admin'))
  execute function private.after_admin_demoted();
revoke execute on function private.after_admin_demoted() from public, anon, authenticated;

-- Codes already left behind by people who are no longer admins.
update public.household_invitations i set revoked_at = now()
where i.accepted_at is null and i.revoked_at is null
  and not exists (select 1 from public.household_members m
                  where m.household_id = i.household_id and m.user_id = i.created_by
                    and m.role in ('owner', 'admin'));


alter table private.task_repeats add column next_id uuid;

CREATE OR REPLACE FUNCTION private.after_task_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_next timestamptz;
  v_step interval;
  v_copy uuid;
begin
  if tg_op = 'INSERT' then
    -- The next copy of a repeating task isn't news.
    if pg_trigger_depth() = 1 then
      perform private.log_activity(new.household_id, 'created', 'task', new.id, 'added a task');
      perform private.notify(new.household_id, new.assignee_id, 'task', 'New task for you', null, '/task/' || new.id);
    end if;
  elsif tg_op = 'UPDATE' then
    if new.assignee_id is distinct from old.assignee_id then
      perform private.notify(new.household_id, new.assignee_id, 'task', 'Task assigned to you', null, '/task/' || new.id);
    end if;
    -- Unticked or sent back: take the next copy away again, or there would be
    -- two of the same chore to do (and to earn from).
    if old.status = 'done' and new.status <> 'done' then
      delete from public.tasks t using private.task_repeats r
      where r.task_id = new.id and t.id = r.next_id and t.status = 'open';
      if found then delete from private.task_repeats where task_id = new.id; end if;
    end if;
    if new.status = 'done' and old.status <> 'done' then
      -- Ticking and unticking again and again must not flood the family.
      if not exists (select 1 from public.activity a
                     where a.household_id = new.household_id and a.entity_id = new.id and a.verb = 'completed'
                       and a.created_at > now() - interval '1 hour') then
        perform private.log_activity(new.household_id, 'completed', 'task', new.id, 'completed a task');
        perform private.notify(new.household_id, new.created_by, 'task', 'Task completed', null, '/task/' || new.id);
      end if;
      if new.recurrence <> 'none' then
        -- Unticking and ticking again must not add another copy.
        insert into private.task_repeats (task_id) values (new.id) on conflict do nothing;
        if found then
          v_step := case new.recurrence
            when 'daily' then interval '1 day' when 'weekly' then interval '7 days'
            when 'monthly' then interval '1 month' else interval '1 year' end;
          v_next := coalesce(new.due_at, now()) + v_step;
          -- A chore done late doesn't owe one copy for every day missed.
          while v_next <= now() loop v_next := v_next + v_step; end loop;
          v_copy := gen_random_uuid();
          update private.task_repeats set next_id = v_copy where task_id = new.id;
          -- Copies the text as it is: the next occurrence reads the same.
          insert into public.tasks (id, household_id, title, description, category, priority, assignee_id, due_at, recurrence, event_id, created_by, points)
          values (v_copy, new.household_id, new.title, new.description, new.category, new.priority,
                  case when private.is_household_member(new.household_id, new.assignee_id) then new.assignee_id end,
                  v_next, new.recurrence, new.event_id, new.created_by, new.points);
        end if;
      end if;
    end if;
  end if;
  return null;
end $function$;

CREATE OR REPLACE FUNCTION public.export_my_data()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  perform private.check_rate('export', 5, 3600);
  return jsonb_build_object(
    'exported_at', now(),
    'account', (select jsonb_build_object('id', u.id, 'email', u.email, 'created_at', u.created_at) from auth.users u where u.id = v_uid),
    'profile', (select to_jsonb(p) from public.profiles p where p.id = v_uid),
    'food_profile', (select to_jsonb(f) from public.food_profiles f where f.user_id = v_uid),
    'encryption', (select jsonb_build_object('public_key', k.public_key, 'updated_at', k.updated_at) from public.user_keys k where k.user_id = (select auth.uid())),
    'meal_votes', coalesce((select jsonb_agg(jsonb_build_object('day', o.day, 'slot', o.slot, 'recipe_id', o.recipe_id, 'vote', v.vote, 'created_at', v.created_at))
      from public.meal_votes v join public.meal_options o on o.id = v.option_id where v.user_id = (select auth.uid())), '[]'),
    'shared_locations', coalesce((select jsonb_agg(jsonb_build_object('household', h.name, 'latitude', l.latitude, 'longitude', l.longitude, 'precise', l.precise, 'place', l.place, 'updated_at', l.updated_at))
      from public.member_locations l join public.households h on h.id = l.household_id where l.user_id = v_uid), '[]'),
    'memberships', coalesce((select jsonb_agg(jsonb_build_object('household', h.name, 'role', m.role, 'title', m.title, 'joined_at', m.joined_at))
      from public.household_members m join public.households h on h.id = m.household_id where m.user_id = v_uid), '[]'),
    'notification_preferences', (select to_jsonb(n) from public.notification_preferences n where n.user_id = v_uid),
    'tasks_created_or_assigned', coalesce((select jsonb_agg(to_jsonb(t)) from public.tasks t where (t.created_by = v_uid or t.assignee_id = v_uid) and t.household_id in (select private.my_household_ids())), '[]'),
    'events_created', coalesce((select jsonb_agg(to_jsonb(e)) from public.events e where e.created_by = v_uid and e.household_id in (select private.my_household_ids())), '[]'),
    'reminders', coalesce((select jsonb_agg(to_jsonb(r)) from public.reminders r where r.created_by = v_uid), '[]'),
    'announcements', coalesce((select jsonb_agg(to_jsonb(a)) from public.announcements a where a.author_id = v_uid and a.household_id in (select private.my_household_ids())), '[]'),
    'messages_sent', coalesce((select jsonb_agg(jsonb_build_object('body', x.body, 'created_at', x.created_at)) from public.messages x where x.sender_id = v_uid), '[]'),
    'memories_posted', coalesce((select jsonb_agg(jsonb_build_object('title', x.title, 'note', x.note, 'place', x.place, 'happened_on', x.happened_on, 'household_id', x.household_id, 'photos', (select count(*) from public.memory_photos p where p.memory_id = x.id), 'created_at', x.created_at)) from public.memories x where x.created_by = v_uid), '[]'),
    'points', coalesce((select jsonb_agg(jsonb_build_object('kind', p.kind, 'amount', p.amount, 'approved', p.approved, 'note', p.note, 'created_at', p.created_at))
      from public.point_entries p where p.user_id = v_uid), '[]'),
    'reward_claims', coalesce((select jsonb_agg(jsonb_build_object('title', c.title, 'cost', c.cost, 'status', c.status, 'created_at', c.created_at))
      from public.reward_claims c where c.user_id = v_uid), '[]'),
    'message_marks', coalesce((select jsonb_agg(jsonb_build_object('message_id', k.message_id, 'kind', k.kind, 'value', k.value, 'created_at', k.created_at))
      from public.message_marks k where k.user_id = v_uid), '[]'),
    'library_items', coalesce((select jsonb_agg(to_jsonb(l)) from public.library_items l where l.created_by = v_uid and l.household_id in (select private.my_household_ids())
        and (not l.adults_only or l.household_id in (select private.my_adult_household_ids()))), '[]'),
    'shopping_items_added', coalesce((select jsonb_agg(jsonb_build_object('name', s.name, 'created_at', s.created_at)) from public.shopping_items s where s.created_by = v_uid), '[]')
  );
end $function$;

CREATE OR REPLACE FUNCTION public.update_member(p_household uuid, p_user uuid, p_role household_role DEFAULT NULL::household_role, p_title text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := (select auth.uid());
  v_caller public.household_role := private.member_role(p_household);
  v_target public.household_role;
begin
  -- Outsiders learn nothing, not even who is in the household.
  if v_caller is null then raise exception 'Member not found' using errcode = 'P0002'; end if;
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
end $function$;

CREATE OR REPLACE FUNCTION public.remove_member(p_household uuid, p_user uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := (select auth.uid());
  v_caller public.household_role := private.member_role(p_household);
  v_target public.household_role;
begin
  if v_caller is null then raise exception 'Member not found' using errcode = 'P0002'; end if;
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
end $function$;

-- Lists, reminders and the library change on other phones straight away too.
alter publication supabase_realtime add table public.shopping_lists, public.reminders, public.library_items;

CREATE OR REPLACE FUNCTION private.award_task_points()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := (select auth.uid());
  v_earner uuid;
  v_counts boolean;
  v_quiet boolean;
begin
  if new.status = 'done' and (tg_op = 'INSERT' or old.status <> 'done') and new.points > 0 then
    v_earner := coalesce(new.assignee_id, new.completed_by);
    if v_earner is null or not private.is_household_member(new.household_id, v_earner) then
      return null;
    end if;
    v_counts := private.is_adult(new.household_id) or exists (
      select 1 from public.household_members m
      where m.household_id = new.household_id and m.user_id = v_earner and m.role in ('owner', 'admin', 'adult'));
    insert into public.point_entries (household_id, user_id, kind, amount, approved, task_id, created_by, decided_by, decided_at)
    values (new.household_id, v_earner, 'chore', new.points, v_counts, new.id, v_uid,
            case when v_counts then v_uid end, case when v_counts then now() end)
    on conflict (task_id) where kind = 'chore' do nothing;
    -- Ticked off before within the hour: the family has already been told.
    v_quiet := exists (select 1 from public.activity x
                       where x.household_id = new.household_id and x.entity_id = new.id and x.verb = 'completed' and x.created_at < now()
                         and x.created_at > now() - interval '1 hour');
    if v_quiet then
      null;
    elsif v_counts then
      perform private.notify(new.household_id, v_earner, 'task', 'You earned ' || new.points || ' points', null, '/rewards');
    else
      perform private.notify_adults(new.household_id, 'A finished chore is waiting for your OK', '/rewards');
    end if;
  elsif tg_op = 'UPDATE' and old.status = 'done' and new.status <> 'done' then
    delete from public.point_entries where task_id = new.id and kind = 'chore';
  end if;
  return null;
end $function$;
