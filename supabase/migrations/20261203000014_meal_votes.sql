-- Family meal vote: anyone in the family (children too) can suggest a dish for
-- a meal and vote yes or no on the ideas. When more than half the family says
-- yes to one dish, and no other idea has as many yeses, that dish goes into
-- the plan and is locked. A parent can also settle a tie by picking an idea.
--
-- Privacy model
--   * The dish is end-to-end encrypted exactly like meal_plans.recipe_id (same
--     key and same "meal_plans.recipe_id" context), so the server never learns
--     what was suggested. When the family agrees, the server copies the sealed
--     value into the plan without reading it.
--   * Votes say who voted yes or no on which idea; that's visible to the family
--     (kids like seeing who agrees) but never leaves it.

create table public.meal_options (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  day date not null,
  slot text not null check (slot in ('breakfast', 'lunch', 'dinner')),
  recipe_id text not null check (char_length(recipe_id) <= 400 and private.is_sealed(recipe_id)),
  suggested_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);

create index meal_options_slot_idx on public.meal_options (household_id, day, slot);
create index meal_options_suggested_by_idx on public.meal_options (suggested_by);

create table public.meal_votes (
  option_id uuid not null references public.meal_options (id) on delete cascade,
  household_id uuid not null references public.households (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  vote smallint not null check (vote in (-1, 1)),
  created_at timestamptz not null default now(),
  primary key (option_id, user_id)
);

create index meal_votes_household_idx on public.meal_votes (household_id);
create index meal_votes_user_idx on public.meal_votes (user_id);

-- Suggestions: the suggester is always the caller, a meal can hold at most
-- eight ideas, and nobody votes on meals that are long gone.
create or replace function private.guard_meal_option()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.suggested_by := (select auth.uid());
  new.created_at := now();
  if new.day < current_date - 1 then
    raise exception 'That meal has already passed' using errcode = '22023';
  end if;
  if (select count(*) from public.meal_options o
      where o.household_id = new.household_id and o.day = new.day and o.slot = new.slot) >= 8 then
    raise exception 'This meal already has 8 ideas. Vote on those first.' using errcode = '22023';
  end if;
  return new;
end $$;

create trigger meal_options_guard before insert on public.meal_options
  for each row execute function private.guard_meal_option();
create trigger throttle_meal_options before insert on public.meal_options
  for each row execute function private.throttle('content', '200', '60');

-- Votes: always the caller's own, and always in the option's household.
create or replace function private.guard_meal_vote()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.user_id := (select auth.uid());
  select o.household_id into new.household_id from public.meal_options o where o.id = new.option_id;
  if new.household_id is null then
    raise exception 'That idea is no longer open' using errcode = 'P0002';
  end if;
  if tg_op = 'UPDATE' and (new.option_id <> old.option_id or old.user_id <> new.user_id) then
    raise exception 'Votes cannot be moved' using errcode = '42501';
  end if;
  new.created_at := now();
  return new;
end $$;

create trigger meal_votes_guard before insert or update on public.meal_votes
  for each row execute function private.guard_meal_vote();
create trigger throttle_meal_votes before insert on public.meal_votes
  for each row execute function private.throttle('content', '200', '60');

alter table public.meal_options enable row level security;
alter table public.meal_votes enable row level security;

-- Every member can see, suggest and vote; that's the point.
create policy meal_options_select on public.meal_options for select to authenticated
  using (household_id in (select private.my_household_ids()));
create policy meal_options_insert on public.meal_options for insert to authenticated
  with check (private.is_member(household_id));
-- Take back your own idea, or a parent/teen tidies up.
create policy meal_options_delete on public.meal_options for delete to authenticated
  using (suggested_by = (select auth.uid()) or private.can_contribute(household_id));

create policy meal_votes_select on public.meal_votes for select to authenticated
  using (household_id in (select private.my_household_ids()));
create policy meal_votes_insert on public.meal_votes for insert to authenticated
  with check (user_id = (select auth.uid()) and private.is_member(household_id));
create policy meal_votes_update on public.meal_votes for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()) and private.is_member(household_id));
create policy meal_votes_delete on public.meal_votes for delete to authenticated
  using (user_id = (select auth.uid()));

grant select, insert, delete on public.meal_options to authenticated;
grant select, insert, update, delete on public.meal_votes to authenticated;

alter publication supabase_realtime add table public.meal_options, public.meal_votes;

-- Close the vote for one idea's meal.
--   'agreed'  more than half the family said yes and no other idea has as many yeses
--   'picked'  a parent (owner, admin or adult) chose it with p_pick
--   'open'    not decided yet; nothing changes
-- On 'agreed' or 'picked' the sealed dish is copied into the plan, locked, and
-- that meal's ideas and votes are cleared.
create or replace function public.settle_meal_vote(p_option uuid, p_pick boolean default false)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare
  o public.meal_options;
  v_members int;
  v_yes int;
  v_rival int;
  v_result text;
begin
  select * into o from public.meal_options where id = p_option for update;
  if not found then
    raise exception 'That idea is no longer open' using errcode = 'P0002';
  end if;
  if not private.is_member(o.household_id) then
    raise exception 'Not a member of this household' using errcode = '42501';
  end if;

  select count(*) into v_members from public.household_members where household_id = o.household_id;

  -- Only people still in the family count.
  select count(*) into v_yes
  from public.meal_votes v
  join public.household_members m on m.household_id = o.household_id and m.user_id = v.user_id
  where v.option_id = o.id and v.vote = 1;

  select coalesce(max(c), 0) into v_rival from (
    select count(*) c
    from public.meal_options x
    join public.meal_votes v on v.option_id = x.id and v.vote = 1
    join public.household_members m on m.household_id = x.household_id and m.user_id = v.user_id
    where x.household_id = o.household_id and x.day = o.day and x.slot = o.slot and x.id <> o.id
    group by x.id
  ) s;

  if v_yes * 2 > v_members and v_yes > v_rival then
    v_result := 'agreed';
  elsif p_pick and private.is_adult(o.household_id) then
    v_result := 'picked';
  elsif p_pick then
    raise exception 'Only a parent can pick without a majority' using errcode = '42501';
  else
    return 'open';
  end if;

  insert into public.meal_plans (household_id, day, slot, recipe_id, servings, locked, created_by)
  values (o.household_id, o.day, o.slot, o.recipe_id, least(greatest(v_members, 1), 30), true, (select auth.uid()))
  on conflict (household_id, day, slot)
  do update set recipe_id = excluded.recipe_id, locked = true;

  delete from public.meal_options where household_id = o.household_id and day = o.day and slot = o.slot;
  return v_result;
end $$;

revoke execute on function public.settle_meal_vote from public, anon;
grant execute on function public.settle_meal_vote to authenticated;

-- "Download my data" includes your meal votes.
do $$
declare v_def text;
begin
  select pg_get_functiondef('public.export_my_data'::regproc) into v_def;
  if position('meal_votes' in v_def) = 0 then
    v_def := replace(v_def, $r$'shared_locations'$r$,
      $r$'meal_votes', coalesce((select jsonb_agg(jsonb_build_object('day', o.day, 'slot', o.slot, 'recipe_id', o.recipe_id, 'vote', v.vote, 'created_at', v.created_at))
      from public.meal_votes v join public.meal_options o on o.id = v.option_id where v.user_id = (select auth.uid())), '[]'),
    'shared_locations'$r$);
    execute v_def;
  end if;
end $$;
