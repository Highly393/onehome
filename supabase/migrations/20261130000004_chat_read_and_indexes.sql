-- Read tracking for chats, plus covering indexes for foreign keys flagged by
-- the Supabase performance advisor.

-- Marks a conversation read for the caller. Household chats have no member
-- rows until someone reads them, so this inserts the caller's row on demand.
create or replace function public.mark_conversation_read(p_conversation uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid());
begin
  if v_uid is null or not private.can_access_conversation(p_conversation) then
    raise exception 'Conversation not found' using errcode = '42501';
  end if;
  insert into public.conversation_members (conversation_id, user_id, last_read_at)
  values (p_conversation, v_uid, now())
  on conflict (conversation_id, user_id) do update set last_read_at = excluded.last_read_at;
end $$;
revoke execute on function public.mark_conversation_read from public, anon;
grant execute on function public.mark_conversation_read to authenticated;

create index if not exists activity_actor_idx on public.activity (actor_id);
create index if not exists announcement_reads_user_idx on public.announcement_reads (user_id);
create index if not exists announcements_author_idx on public.announcements (author_id);
create index if not exists conversations_created_by_idx on public.conversations (created_by);
create index if not exists event_members_household_idx on public.event_members (household_id);
create index if not exists events_created_by_idx on public.events (created_by);
create index if not exists household_invitations_accepted_by_idx on public.household_invitations (accepted_by);
create index if not exists household_invitations_created_by_idx on public.household_invitations (created_by);
create index if not exists households_created_by_idx on public.households (created_by);
create index if not exists library_items_created_by_idx on public.library_items (created_by);
create index if not exists messages_sender_idx on public.messages (sender_id);
create index if not exists notifications_household_idx on public.notifications (household_id);
create index if not exists reminders_event_idx on public.reminders (event_id);
create index if not exists reminders_task_idx on public.reminders (task_id);
create index if not exists shopping_items_created_by_idx on public.shopping_items (created_by);
create index if not exists shopping_items_done_by_idx on public.shopping_items (done_by);
create index if not exists shopping_lists_created_by_idx on public.shopping_lists (created_by);
create index if not exists tasks_completed_by_idx on public.tasks (completed_by);
create index if not exists tasks_created_by_idx on public.tasks (created_by);
