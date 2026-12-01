-- Meal planner: personal food profiles (private), anonymised household food
-- rules, and a shared weekly meal plan.
--
-- Privacy model
--   * food_profiles rows are readable and writable only by their owner. Health
--     needs and weight never leave the row except through the person's own
--     data export.
--   * household_food_rules() returns the union of everyone's rules with no
--     names attached ("someone needs low salt"), which is all a planner needs.
--   * Weight is never stored for anyone who is a teen or child in any household.

create table public.food_profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  cuisines text[] not null default '{}'
    check (cuisines <@ array['north_indian', 'south_indian', 'gujarati', 'bengali', 'arabic', 'mediterranean', 'asian', 'continental']::text[]),
  diet text not null default 'any'
    check (diet in ('any', 'vegetarian', 'eggetarian', 'vegan', 'jain', 'pescatarian')),
  halal boolean not null default false,
  allergies text[] not null default '{}'
    check (allergies <@ array['nuts', 'peanuts', 'dairy', 'gluten', 'eggs', 'shellfish', 'fish', 'soy', 'sesame']::text[]),
  health text[] not null default '{}'
    check (health <@ array['low_sugar', 'low_salt', 'heart_healthy', 'high_protein', 'low_carb', 'pcos', 'light_meals']::text[]),
  weight_kg numeric(5, 1) check (weight_kg is null or weight_kg between 20 and 300),
  goal text check (goal is null or goal in ('lose', 'maintain', 'gain')),
  updated_at timestamptz not null default now()
);

alter table public.food_profiles enable row level security;

create policy food_profiles_own_select on public.food_profiles for select to authenticated
  using (user_id = (select auth.uid()));
create policy food_profiles_own_insert on public.food_profiles for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy food_profiles_own_update on public.food_profiles for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy food_profiles_own_delete on public.food_profiles for delete to authenticated
  using (user_id = (select auth.uid()));

grant select, insert, update, delete on public.food_profiles to authenticated;

create or replace function private.guard_food_profile()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.updated_at := now();
  -- Data minimisation: no weight for children and teens.
  if exists (
    select 1 from public.household_members m
    where m.user_id = new.user_id and m.role in ('teen', 'child')
  ) then
    new.weight_kg := null;
  end if;
  return new;
end $$;

create trigger food_profiles_guard before insert or update on public.food_profiles
  for each row execute function private.guard_food_profile();
create trigger throttle_food_profiles before insert on public.food_profiles
  for each row execute function private.throttle('content', '200', '60');

-- Anonymised rules for a household: unions and distinct values, never names.
create or replace function public.household_food_rules(p_household uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  if not private.is_member(p_household) then
    raise exception 'Not a member of this household' using errcode = '42501';
  end if;
  select jsonb_build_object(
    'members', (select count(*) from public.household_members where household_id = p_household),
    'profiles', count(f.user_id),
    'diets', coalesce(jsonb_agg(distinct f.diet) filter (where f.diet <> 'any'), '[]'),
    'halal', coalesce(bool_or(f.halal), false),
    'allergies', coalesce((select jsonb_agg(distinct a) from public.food_profiles f2
        join public.household_members m2 on m2.user_id = f2.user_id and m2.household_id = p_household,
        unnest(f2.allergies) a), '[]'),
    'health', coalesce((select jsonb_agg(distinct h) from public.food_profiles f3
        join public.household_members m3 on m3.user_id = f3.user_id and m3.household_id = p_household,
        unnest(f3.health || case when f3.goal = 'lose' then array['light_meals'] else array[]::text[] end) h), '[]'),
    'cuisines', coalesce((select jsonb_agg(distinct c) from public.food_profiles f4
        join public.household_members m4 on m4.user_id = f4.user_id and m4.household_id = p_household,
        unnest(f4.cuisines) c), '[]')
  ) into v
  from public.household_members m
  left join public.food_profiles f on f.user_id = m.user_id
  where m.household_id = p_household;
  return v;
end $$;

revoke execute on function public.household_food_rules from public, anon;
grant execute on function public.household_food_rules to authenticated;

-- Shared weekly plan. Recipes live in the app, so only their ids are stored.
create table public.meal_plans (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  day date not null,
  slot text not null check (slot in ('breakfast', 'lunch', 'dinner')),
  recipe_id text not null check (recipe_id ~ '^[a-z0-9_]{2,60}$'),
  servings smallint not null default 4 check (servings between 1 and 30),
  locked boolean not null default false,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  updated_at timestamptz not null default now(),
  unique (household_id, day, slot)
);

create index meal_plans_created_by_idx on public.meal_plans (created_by);

alter table public.meal_plans enable row level security;

create policy meal_plans_select on public.meal_plans for select to authenticated
  using (household_id in (select private.my_household_ids()));
create policy meal_plans_insert on public.meal_plans for insert to authenticated
  with check (private.can_contribute(household_id));
create policy meal_plans_update on public.meal_plans for update to authenticated
  using (private.can_contribute(household_id)) with check (private.can_contribute(household_id));
create policy meal_plans_delete on public.meal_plans for delete to authenticated
  using (private.can_contribute(household_id));

grant select, insert, update, delete on public.meal_plans to authenticated;

create trigger meal_plans_touch before update on public.meal_plans
  for each row execute function private.touch_updated_at();
create trigger throttle_meal_plans before insert on public.meal_plans
  for each row execute function private.throttle('content', '200', '60');

alter publication supabase_realtime add table public.meal_plans;

-- Include the food profile in "Download my data".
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
