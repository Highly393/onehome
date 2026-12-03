-- Chore rewards: children (and anyone else) earn points for finished tasks and
-- spend them on rewards the family sets up.
--
-- How it works
--   * Parents and adults put points on a task (0 to 1000). Only they can set or
--     change them; teens' own tasks stay at 0.
--   * When a task with points is completed, the person it is assigned to (or
--     whoever finished it, if nobody was) gets an entry. If an adult ticked it
--     off, or the earner is an adult, it counts at once. Otherwise it waits for
--     a parent's OK, so ticking a chore early or twice can't mint points.
--     Re-opening the task takes its points back; a task earns at most once.
--   * Adults set up rewards (title encrypted on the phone, cost in points).
--   * Claiming a reward holds the points straight away, so they can't be spent
--     twice. A parent marks it given, or declines it and the points come back.
--     The person can cancel while it is waiting.
--   * Adults can give bonus points or take some away, with an optional
--     encrypted note.
--
-- Readable to the server: amounts, who earned or spent, which task, dates and
-- status. Reward titles and notes are ciphertext (oh1.*), like other family
-- content. Points can only change through the functions below.

-- ---------------------------------------------------------------------------
-- Points on tasks
-- ---------------------------------------------------------------------------
alter table public.tasks
  add column points int not null default 0 check (points between 0 and 1000);
grant update (points) on public.tasks to authenticated;

create or replace function private.guard_task_points()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- Rows written by other triggers (the next copy of a recurring task) and
  -- by the service itself keep their points.
  if pg_trigger_depth() > 1 or (select auth.uid()) is null or private.is_adult(new.household_id) then
    return new;
  end if;
  if (tg_op = 'INSERT' and new.points <> 0) or (tg_op = 'UPDATE' and new.points <> old.points) then
    raise exception 'Only a parent or adult can put points on a task' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger tasks_points_guard before insert or update on public.tasks
  for each row execute function private.guard_task_points();

-- ---------------------------------------------------------------------------
-- Rewards the family can spend points on
-- ---------------------------------------------------------------------------
create table public.rewards (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  title text not null check (char_length(title) <= 1000 and private.is_sealed(title)),
  cost int not null check (cost between 1 and 100000),
  archived_at timestamptz,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index rewards_household_idx on public.rewards (household_id) where archived_at is null;
create index rewards_created_by_idx on public.rewards (created_by);
create trigger rewards_touch before update on public.rewards
  for each row execute function private.touch_updated_at();
create trigger throttle_rewards before insert on public.rewards
  for each row execute function private.throttle('rewards', '30', '60');

alter table public.rewards enable row level security;
revoke all on public.rewards from anon, authenticated;
grant select, insert, delete on public.rewards to authenticated;
grant update (title, cost, archived_at) on public.rewards to authenticated;

create policy rewards_select on public.rewards for select to authenticated
  using (household_id in (select private.my_household_ids()));
create policy rewards_insert on public.rewards for insert to authenticated
  with check (created_by = (select auth.uid()) and private.is_adult(household_id));
create policy rewards_update on public.rewards for update to authenticated
  using (private.is_adult(household_id)) with check (private.is_adult(household_id));
create policy rewards_delete on public.rewards for delete to authenticated
  using (private.is_adult(household_id));

-- ---------------------------------------------------------------------------
-- Claims and the points ledger (written only by the functions below)
-- ---------------------------------------------------------------------------
create type public.claim_status as enum ('pending', 'given', 'declined', 'cancelled');
create type public.point_kind as enum ('chore', 'bonus', 'reward');

create table public.reward_claims (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  reward_id uuid references public.rewards (id) on delete set null,
  user_id uuid not null references auth.users (id) on delete cascade,
  -- Copied from the reward (still ciphertext) so history survives edits.
  title text not null check (char_length(title) <= 1000 and private.is_sealed(title)),
  cost int not null check (cost between 1 and 100000),
  status public.claim_status not null default 'pending',
  created_at timestamptz not null default now(),
  decided_by uuid references auth.users (id) on delete set null,
  decided_at timestamptz
);
create index reward_claims_household_idx on public.reward_claims (household_id, created_at desc);
create index reward_claims_user_idx on public.reward_claims (user_id);
create index reward_claims_reward_idx on public.reward_claims (reward_id);
create index reward_claims_decided_by_idx on public.reward_claims (decided_by);

create table public.point_entries (
  id bigint generated always as identity primary key,
  household_id uuid not null references public.households (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  kind public.point_kind not null,
  amount int not null check (amount between -100000 and 100000 and amount <> 0),
  -- Chores done by children wait for a parent's OK; everything else counts at once.
  approved boolean not null default false,
  task_id uuid references public.tasks (id) on delete set null,
  claim_id uuid references public.reward_claims (id) on delete cascade,
  note text check (note is null or (char_length(note) <= 2000 and private.is_sealed(note))),
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  decided_by uuid references auth.users (id) on delete set null,
  decided_at timestamptz
);
create unique index point_entries_task_once on public.point_entries (task_id) where kind = 'chore';
create index point_entries_member_idx on public.point_entries (household_id, user_id);
create index point_entries_waiting_idx on public.point_entries (household_id) where not approved;
create index point_entries_user_idx on public.point_entries (user_id);
create index point_entries_claim_idx on public.point_entries (claim_id);
create index point_entries_created_by_idx on public.point_entries (created_by);
create index point_entries_decided_by_idx on public.point_entries (decided_by);

alter table public.reward_claims enable row level security;
alter table public.point_entries enable row level security;
revoke all on public.reward_claims, public.point_entries from anon, authenticated;
grant select on public.reward_claims, public.point_entries to authenticated;

-- The family sees everyone's points (it's a shared chart on the fridge).
create policy reward_claims_select on public.reward_claims for select to authenticated
  using (household_id in (select private.my_household_ids()));
create policy point_entries_select on public.point_entries for select to authenticated
  using (household_id in (select private.my_household_ids()));

create or replace function private.points_balance(p_household uuid, p_user uuid)
returns int language sql stable security definer set search_path = '' as $$
  select coalesce(sum(amount), 0)::int from public.point_entries
  where household_id = p_household and user_id = p_user and approved
$$;

create or replace function private.notify_adults(p_household uuid, p_title text, p_link text)
returns void language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  for r in select m.user_id from public.household_members m
           where m.household_id = p_household and m.role in ('owner', 'admin', 'adult') loop
    perform private.notify(p_household, r.user_id, 'task', p_title, null, p_link);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Earning: completing a task with points
-- ---------------------------------------------------------------------------
create or replace function private.award_task_points()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_earner uuid;
  v_counts boolean;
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
    if v_counts then
      perform private.notify(new.household_id, v_earner, 'task', 'You earned ' || new.points || ' points', null, '/rewards');
    else
      perform private.notify_adults(new.household_id, 'A finished chore is waiting for your OK', '/rewards');
    end if;
  elsif tg_op = 'UPDATE' and old.status = 'done' and new.status <> 'done' then
    delete from public.point_entries where task_id = new.id and kind = 'chore';
  end if;
  return null;
end $$;
create trigger tasks_award_points after insert or update of status on public.tasks
  for each row execute function private.award_task_points();

-- A deleted task takes its unapproved points with it; approved ones stay earned.
create or replace function private.before_task_delete_points()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.point_entries where task_id = old.id and kind = 'chore' and not approved;
  return old;
end $$;
create trigger tasks_delete_points before delete on public.tasks
  for each row execute function private.before_task_delete_points();

-- The next copy of a recurring task keeps its points (otherwise unchanged
-- from migration 11).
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
        insert into public.tasks (household_id, title, description, category, priority, assignee_id, due_at, recurrence, event_id, created_by, points)
        values (new.household_id, new.title, new.description, new.category, new.priority, new.assignee_id, v_next, new.recurrence, new.event_id, new.created_by, new.points);
      end if;
    end if;
  end if;
  return null;
end $$;

-- ---------------------------------------------------------------------------
-- Functions the app calls
-- ---------------------------------------------------------------------------

-- Everyone's points in a household: spendable balance, points waiting for a
-- parent's OK, and the total ever earned.
create or replace function public.point_balances(p_household uuid)
returns table (user_id uuid, balance int, waiting int, earned int)
language sql stable security definer set search_path = '' as $$
  select m.user_id,
         coalesce(sum(e.amount) filter (where e.approved), 0)::int,
         coalesce(sum(e.amount) filter (where not e.approved), 0)::int,
         coalesce(sum(e.amount) filter (where e.approved and e.kind <> 'reward' and e.amount > 0), 0)::int
  from public.household_members m
  left join public.point_entries e on e.household_id = m.household_id and e.user_id = m.user_id
  where m.household_id = p_household and private.is_member(p_household)
  group by m.user_id
$$;

-- A parent approves a finished chore, or sends it back (the task re-opens).
create or replace function public.review_chore(p_entry bigint, p_approve boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  e public.point_entries;
begin
  select * into e from public.point_entries where id = p_entry for update;
  if not found or not private.is_member(e.household_id) then
    raise exception 'That chore is no longer waiting' using errcode = 'P0002';
  end if;
  if not private.is_adult(e.household_id) then
    raise exception 'Only a parent or adult can approve chores' using errcode = '42501';
  end if;
  if e.kind <> 'chore' or e.approved then
    raise exception 'That chore has already been approved' using errcode = 'P0001';
  end if;
  if e.user_id = v_uid then
    raise exception 'Someone else needs to approve your own chore' using errcode = '42501';
  end if;
  if p_approve then
    update public.point_entries set approved = true, decided_by = v_uid, decided_at = now() where id = p_entry;
    perform private.notify(e.household_id, e.user_id, 'task', 'You earned ' || e.amount || ' points', null, '/rewards');
  else
    delete from public.point_entries where id = p_entry;
    if e.task_id is not null then
      update public.tasks set status = 'open' where id = e.task_id and status = 'done';
      perform private.notify(e.household_id, e.user_id, 'task', 'A chore needs another go', null, '/task/' || e.task_id);
    end if;
  end if;
end $$;

-- Spend points on a reward. The points are held until a parent hands it over.
create or replace function public.claim_reward(p_reward uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  r public.rewards;
  v_claim uuid;
begin
  select * into r from public.rewards where id = p_reward and archived_at is null;
  if not found or not private.is_member(r.household_id) then
    raise exception 'That reward is no longer available' using errcode = 'P0002';
  end if;
  perform private.check_rate('claims', 10, 60);
  -- One claim at a time per person, so two quick taps can't overspend.
  perform pg_advisory_xact_lock(hashtextextended(r.household_id::text || v_uid::text, 13));
  if private.points_balance(r.household_id, v_uid) < r.cost then
    raise exception 'You need % more points for that', r.cost - private.points_balance(r.household_id, v_uid)
      using errcode = 'P0001';
  end if;
  insert into public.reward_claims (household_id, reward_id, user_id, title, cost)
  values (r.household_id, r.id, v_uid, r.title, r.cost) returning id into v_claim;
  insert into public.point_entries (household_id, user_id, kind, amount, approved, claim_id)
  values (r.household_id, v_uid, 'reward', -r.cost, true, v_claim);
  perform private.notify_adults(r.household_id, 'A reward was claimed', '/rewards');
  return v_claim;
end $$;

-- p_action: 'give' or 'decline' (a parent), or 'cancel' (the person who claimed).
create or replace function public.settle_claim(p_claim uuid, p_action text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  c public.reward_claims;
begin
  select * into c from public.reward_claims where id = p_claim for update;
  if not found or not private.is_member(c.household_id) then
    raise exception 'We couldn’t find that reward claim' using errcode = 'P0002';
  end if;
  if c.status <> 'pending' then
    raise exception 'That reward has already been sorted' using errcode = 'P0001';
  end if;
  if p_action = 'cancel' then
    if c.user_id <> v_uid then
      raise exception 'Only the person who claimed it can cancel' using errcode = '42501';
    end if;
  elsif p_action in ('give', 'decline') then
    if not private.is_adult(c.household_id) then
      raise exception 'Only a parent or adult can hand out rewards' using errcode = '42501';
    end if;
  else
    raise exception 'Unknown action' using errcode = '22023';
  end if;

  update public.reward_claims
  set status = case p_action when 'give' then 'given' when 'decline' then 'declined' else 'cancelled' end::public.claim_status,
      decided_by = v_uid, decided_at = now()
  where id = p_claim;
  if p_action <> 'give' then
    -- Points come back.
    delete from public.point_entries where claim_id = p_claim;
  end if;
  if p_action = 'give' then
    perform private.notify(c.household_id, c.user_id, 'task', 'Your reward is on its way', null, '/rewards');
  elsif p_action = 'decline' then
    perform private.notify(c.household_id, c.user_id, 'task', 'A reward wasn’t approved; your points are back', null, '/rewards');
  end if;
end $$;

-- Bonus points (or taking some away) from a parent, with an optional sealed note.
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
  if p_note is not null and not private.is_sealed(p_note) then
    raise exception 'Content must be encrypted on the device before saving (point_entries.note)'
      using errcode = '22023', hint = 'Update the app to the latest version.';
  end if;
  perform private.check_rate('points', 30, 60);
  insert into public.point_entries (household_id, user_id, kind, amount, approved, note, decided_by, decided_at)
  values (p_household, p_user, 'bonus', p_amount, true, p_note, v_uid, now());
  perform private.notify(p_household, p_user, 'task',
    case when p_amount > 0 then 'You got ' || p_amount || ' bonus points' else 'Your points changed' end, null, '/rewards');
end $$;

revoke execute on function public.point_balances, public.review_chore, public.claim_reward,
  public.settle_claim, public.give_points from public, anon;
grant execute on function public.point_balances, public.review_chore, public.claim_reward,
  public.settle_claim, public.give_points to authenticated;
revoke execute on function private.points_balance, private.notify_adults, private.guard_task_points,
  private.award_task_points, private.before_task_delete_points from public, anon, authenticated;

-- Live updates so a child sees the OK arrive.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.point_entries, public.reward_claims, public.rewards;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Download my data includes points and claims.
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
    'shopping_items_added', coalesce((select jsonb_agg(jsonb_build_object('name', s.name, 'created_at', s.created_at)) from public.shopping_items s where s.created_by = v_uid), '[]'),
    'points', coalesce((select jsonb_agg(jsonb_build_object('kind', p.kind, 'amount', p.amount, 'approved', p.approved, 'note', p.note, 'created_at', p.created_at))
      from public.point_entries p where p.user_id = v_uid), '[]'),
    'reward_claims', coalesce((select jsonb_agg(jsonb_build_object('title', c.title, 'cost', c.cost, 'status', c.status, 'created_at', c.created_at))
      from public.reward_claims c where c.user_id = v_uid), '[]')
  );
end $$;
