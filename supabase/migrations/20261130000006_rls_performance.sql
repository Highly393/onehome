-- RLS performance. The stress test showed per-row membership checks
-- (private.is_member(household_id) evaluated for every row) dominating query
-- time in large households. These policies compute the caller's household and
-- conversation ids once per statement instead, which Postgres turns into a
-- hashed lookup. Access rules are unchanged; the pgTAP suite verifies that.

create or replace function private.my_household_ids()
returns setof uuid language sql stable security definer set search_path = '' as $$
  select household_id from public.household_members where user_id = (select auth.uid())
$$;

create or replace function private.my_adult_household_ids()
returns setof uuid language sql stable security definer set search_path = '' as $$
  select household_id from public.household_members
  where user_id = (select auth.uid()) and role in ('owner', 'admin', 'adult')
$$;

create or replace function private.my_conversation_ids()
returns setof uuid language sql stable security definer set search_path = '' as $$
  select c.id from public.conversations c
  join public.household_members hm on hm.household_id = c.household_id and hm.user_id = (select auth.uid())
  where c.kind = 'household'
     or exists (select 1 from public.conversation_members m where m.conversation_id = c.id and m.user_id = (select auth.uid()))
$$;

grant execute on function private.my_household_ids, private.my_adult_household_ids, private.my_conversation_ids to authenticated;

alter policy households_select on public.households using (id in (select private.my_household_ids()));
alter policy members_select on public.household_members using (household_id in (select private.my_household_ids()));
alter policy activity_select on public.activity using (household_id in (select private.my_household_ids()));
alter policy events_select on public.events using (household_id in (select private.my_household_ids()));
alter policy event_members_select on public.event_members using (household_id in (select private.my_household_ids()));
alter policy tasks_select on public.tasks using (household_id in (select private.my_household_ids()));
alter policy lists_select on public.shopping_lists using (household_id in (select private.my_household_ids()));
alter policy items_select on public.shopping_items using (household_id in (select private.my_household_ids()));
alter policy announcements_select on public.announcements using (household_id in (select private.my_household_ids()));
alter policy reminders_select on public.reminders
  using (household_id in (select private.my_household_ids()) and (created_by = (select auth.uid()) or scope = 'household'));
alter policy library_select on public.library_items
  using (household_id in (select private.my_household_ids())
         and (not adults_only or household_id in (select private.my_adult_household_ids())));

alter policy conversations_select on public.conversations using (id in (select private.my_conversation_ids()));
alter policy conversation_members_select on public.conversation_members using (conversation_id in (select private.my_conversation_ids()));
alter policy messages_select on public.messages using (conversation_id in (select private.my_conversation_ids()));

-- The dashboard checks membership itself and returns only counts for that
-- household, so it can skip per-row RLS and use index-only scans.
create or replace function public.household_dashboard(p_household uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if not private.is_member(p_household) then
    raise exception 'Not a member of this household' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'open_tasks', (select count(*) from public.tasks where household_id = p_household and status = 'open'),
    'my_open_tasks', (select count(*) from public.tasks where household_id = p_household and status = 'open' and assignee_id = v_uid),
    'overdue_tasks', (select count(*) from public.tasks where household_id = p_household and status = 'open' and due_at < now()),
    'open_items', (select count(*) from public.shopping_items i join public.shopping_lists l on l.id = i.list_id
                   where i.household_id = p_household and not i.is_done and l.archived_at is null),
    'unread_notifications', (select count(*) from public.notifications where user_id = v_uid and household_id = p_household and read_at is null),
    'unread_announcements', (select count(*) from public.announcements a where a.household_id = p_household
                              and not exists (select 1 from public.announcement_reads r where r.announcement_id = a.id and r.user_id = v_uid))
  );
end $$;
revoke execute on function public.household_dashboard from public, anon;
grant execute on function public.household_dashboard to authenticated;

create index if not exists shopping_items_open_idx on public.shopping_items (household_id) where not is_done;
