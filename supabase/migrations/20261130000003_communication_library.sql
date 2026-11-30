-- Phase 6 foundations: private household messaging and a shared library.
-- The schema and access rules are in place and tested; the in-app chat UI and
-- file uploads come later. Library items are links and notes only until a
-- private Storage bucket with matching policies is added.

create type public.conversation_kind as enum ('household', 'direct');
create type public.library_kind as enum ('note', 'link', 'contact', 'document');

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  kind public.conversation_kind not null default 'household',
  title text check (title is null or char_length(btrim(title)) between 1 and 60),
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  last_message_at timestamptz
);
create index conversations_household_idx on public.conversations (household_id, last_message_at desc nulls last);
-- One household-wide conversation per household.
create unique index conversations_one_household on public.conversations (household_id) where kind = 'household';

create table public.conversation_members (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  last_read_at timestamptz,
  primary key (conversation_id, user_id)
);
create index conversation_members_user_idx on public.conversation_members (user_id);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id uuid references auth.users (id) on delete set null default auth.uid(),
  body text not null check (char_length(btrim(body)) between 1 and 4000),
  created_at timestamptz not null default now(),
  edited_at timestamptz
);
create index messages_conversation_idx on public.messages (conversation_id, created_at desc);

create table public.library_items (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  kind public.library_kind not null default 'note',
  title text not null check (char_length(btrim(title)) between 1 and 120),
  body text check (body is null or char_length(body) <= 10000),
  url text check (url is null or (char_length(url) <= 2000 and url ~* '^https://')),
  -- Restrict sensitive items (e.g. passport numbers) to adults.
  adults_only boolean not null default false,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index library_items_household_idx on public.library_items (household_id, created_at desc);
create trigger library_items_touch before update on public.library_items
  for each row execute function private.touch_updated_at();

-- A user can read a conversation when they are a household member and either
-- it is the household conversation or they are a listed participant.
create or replace function private.can_access_conversation(p_conversation uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.conversations c
    where c.id = p_conversation
      and private.is_member(c.household_id)
      and (c.kind = 'household' or exists (
        select 1 from public.conversation_members m
        where m.conversation_id = c.id and m.user_id = (select auth.uid())))
  )
$$;
grant execute on function private.can_access_conversation to authenticated;

-- Direct conversations: both participants must belong to the household.
create or replace function public.start_direct_conversation(p_household uuid, p_other uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_id uuid;
begin
  if not private.is_member(p_household) or not private.is_household_member(p_household, p_other) or p_other = v_uid then
    raise exception 'Both people must be members of this household' using errcode = '42501';
  end if;
  select c.id into v_id from public.conversations c
  where c.household_id = p_household and c.kind = 'direct'
    and exists (select 1 from public.conversation_members m where m.conversation_id = c.id and m.user_id = v_uid)
    and exists (select 1 from public.conversation_members m where m.conversation_id = c.id and m.user_id = p_other)
  limit 1;
  if v_id is null then
    insert into public.conversations (household_id, kind, created_by) values (p_household, 'direct', v_uid) returning id into v_id;
    insert into public.conversation_members (conversation_id, user_id) values (v_id, v_uid), (v_id, p_other);
  end if;
  return v_id;
end $$;

create or replace function public.household_conversation(p_household uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not private.is_member(p_household) then
    raise exception 'Not a member of this household' using errcode = '42501';
  end if;
  select id into v_id from public.conversations where household_id = p_household and kind = 'household';
  if v_id is null then
    insert into public.conversations (household_id, kind, created_by) values (p_household, 'household', (select auth.uid()))
    on conflict do nothing returning id into v_id;
    if v_id is null then
      select id into v_id from public.conversations where household_id = p_household and kind = 'household';
    end if;
  end if;
  return v_id;
end $$;

revoke execute on function public.start_direct_conversation, public.household_conversation from public, anon;
grant execute on function public.start_direct_conversation, public.household_conversation to authenticated;

create or replace function private.after_message_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.conversations set last_message_at = new.created_at where id = new.conversation_id;
  return null;
end $$;
create trigger messages_after_insert after insert on public.messages
  for each row execute function private.after_message_insert();

alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.messages enable row level security;
alter table public.library_items enable row level security;

revoke all on public.conversations, public.conversation_members, public.messages, public.library_items from anon;
revoke insert, update, delete on public.conversations, public.conversation_members from authenticated;
grant update (last_read_at) on public.conversation_members to authenticated;
revoke update on public.messages from authenticated;
grant update (body, edited_at) on public.messages to authenticated;
revoke update on public.library_items from authenticated;
grant update (kind, title, body, url, adults_only) on public.library_items to authenticated;

create policy conversations_select on public.conversations for select to authenticated
  using (private.can_access_conversation(id));
create policy conversation_members_select on public.conversation_members for select to authenticated
  using (private.can_access_conversation(conversation_id));
create policy conversation_members_update on public.conversation_members for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy messages_select on public.messages for select to authenticated
  using (private.can_access_conversation(conversation_id));
create policy messages_insert on public.messages for insert to authenticated
  with check (sender_id = (select auth.uid()) and private.can_access_conversation(conversation_id));
create policy messages_update on public.messages for update to authenticated
  using (sender_id = (select auth.uid())) with check (sender_id = (select auth.uid()));
create policy messages_delete on public.messages for delete to authenticated
  using (sender_id = (select auth.uid()));

create policy library_select on public.library_items for select to authenticated
  using (private.is_member(household_id) and (not adults_only or private.is_adult(household_id)));
create policy library_insert on public.library_items for insert to authenticated
  with check (created_by = (select auth.uid()) and private.can_contribute(household_id)
    and (not adults_only or private.is_adult(household_id)));
create policy library_update on public.library_items for update to authenticated
  using (created_by = (select auth.uid()) or private.is_admin(household_id))
  with check (private.is_member(household_id) and (not adults_only or private.is_adult(household_id)));
create policy library_delete on public.library_items for delete to authenticated
  using (created_by = (select auth.uid()) or private.is_admin(household_id));

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.messages;
  end if;
end $$;
