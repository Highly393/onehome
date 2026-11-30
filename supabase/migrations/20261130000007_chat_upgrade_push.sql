-- WhatsApp-style chat: photo and voice attachments in a private Storage
-- bucket, replies, plus push notifications for messages and household
-- updates via the free Expo push service.

create extension if not exists pg_net with schema extensions;

-- ---------------------------------------------------------------------------
-- Messages: attachments and replies
-- ---------------------------------------------------------------------------
alter table public.messages
  add column reply_to uuid references public.messages (id) on delete set null,
  add column attachment_path text check (attachment_path is null or char_length(attachment_path) <= 300),
  add column attachment_kind text check (attachment_kind is null or attachment_kind in ('image', 'audio')),
  add column attachment_meta jsonb check (attachment_meta is null or pg_column_size(attachment_meta) <= 2000);

alter table public.messages drop constraint if exists messages_body_check;
alter table public.messages alter column body drop not null;
alter table public.messages add constraint messages_content_check check (
  (body is null or char_length(body) <= 4000)
  and (char_length(btrim(coalesce(body, ''))) >= 1 or attachment_path is not null)
  and ((attachment_path is null) = (attachment_kind is null))
);
create index if not exists messages_reply_idx on public.messages (reply_to);

-- Attachments must live in the message's own conversation folder, and a reply
-- must point at a message in the same conversation.
create or replace function private.validate_message()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.attachment_path is not null
     and split_part(new.attachment_path, '/', 1) <> new.conversation_id::text then
    raise exception 'Attachment does not belong to this conversation' using errcode = '42501';
  end if;
  if new.reply_to is not null and not exists (
    select 1 from public.messages m where m.id = new.reply_to and m.conversation_id = new.conversation_id) then
    raise exception 'Reply must be in the same conversation' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger messages_validate before insert or update on public.messages
  for each row execute function private.validate_message();

grant update (body, edited_at) on public.messages to authenticated;

-- ---------------------------------------------------------------------------
-- Storage: private bucket, folder per conversation
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('chat-media', 'chat-media', false, 10485760,
        array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'audio/mp4', 'audio/m4a', 'audio/x-m4a', 'audio/aac', 'audio/mpeg', 'audio/webm'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create or replace function private.conversation_folder_ok(p_name text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare v_id uuid;
begin
  begin
    v_id := split_part(p_name, '/', 1)::uuid;
  exception when others then
    return false;
  end;
  return v_id in (select private.my_conversation_ids());
end $$;
grant execute on function private.conversation_folder_ok to authenticated;

create policy chat_media_read on storage.objects for select to authenticated
  using (bucket_id = 'chat-media' and private.conversation_folder_ok(name));
create policy chat_media_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'chat-media' and owner_id = (select auth.uid())::text and private.conversation_folder_ok(name));
create policy chat_media_delete on storage.objects for delete to authenticated
  using (bucket_id = 'chat-media' and owner_id = (select auth.uid())::text);

-- Storage rows can only be removed through the Storage API (Supabase blocks
-- direct deletes so files are never orphaned), so the app deletes a file
-- before deleting its message. This lists the caller's own uploads so
-- account deletion can remove them first.
create or replace function public.my_chat_media_paths()
returns setof text language sql stable security definer set search_path = '' as $$
  select name from storage.objects where bucket_id = 'chat-media' and owner_id = (select auth.uid())::text
$$;
revoke execute on function public.my_chat_media_paths from public, anon;
grant execute on function public.my_chat_media_paths to authenticated;

-- ---------------------------------------------------------------------------
-- Push notifications
-- ---------------------------------------------------------------------------
alter table public.notification_preferences
  add column chat boolean not null default true,
  add column message_previews boolean not null default true;
grant update (chat, message_previews) on public.notification_preferences to authenticated;

create table public.push_tokens (
  token text primary key check (token ~ '^Expo(nent)?PushToken\[[A-Za-z0-9_-]{10,100}\]$'),
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  platform text check (platform in ('ios', 'android')),
  updated_at timestamptz not null default now()
);
create index push_tokens_user_idx on public.push_tokens (user_id);
alter table public.push_tokens enable row level security;
revoke all on public.push_tokens from anon, authenticated;
grant select, delete on public.push_tokens to authenticated;
create policy push_tokens_own_select on public.push_tokens for select to authenticated using (user_id = (select auth.uid()));
create policy push_tokens_own_delete on public.push_tokens for delete to authenticated using (user_id = (select auth.uid()));

-- Registers this device for the caller. A token moves to the new user if the
-- phone changes hands, so pushes never reach a previous account holder.
create or replace function public.register_push_token(p_token text, p_platform text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  perform private.check_rate('push_token', 20, 3600);
  insert into public.push_tokens (token, user_id, platform) values (p_token, v_uid, p_platform)
  on conflict (token) do update set user_id = v_uid, platform = excluded.platform, updated_at = now();
end $$;
revoke execute on function public.register_push_token from public, anon;
grant execute on function public.register_push_token to authenticated;

-- Sends one push per device via Expo's free push service. pg_net is async:
-- a slow or failing push never blocks or rolls back the user's write.
create or replace function private.send_push(p_users uuid[], p_title text, p_body text, p_data jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare v_payload jsonb;
begin
  select jsonb_agg(jsonb_build_object(
           'to', t.token, 'title', left(p_title, 100), 'body', left(coalesce(p_body, ''), 180),
           'data', p_data, 'sound', 'default', 'channelId', 'messages'))
    into v_payload
  from public.push_tokens t where t.user_id = any (p_users);
  if v_payload is null then return; end if;
  perform net.http_post(
    url := 'https://exp.host/--/api/v2/push/send',
    body := v_payload,
    headers := jsonb_build_object('Content-Type', 'application/json', 'Accept', 'application/json')
  );
exception when others then
  -- Push is best-effort; never fail the triggering write.
  null;
end $$;

-- Household notifications (tasks, events, announcements, reminders) are
-- already filtered by preferences when inserted; push each one.
create or replace function private.push_notification()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.send_push(array[new.user_id], new.title, new.body,
    jsonb_build_object('link', new.link, 'household', new.household_id));
  return null;
end $$;
create trigger notifications_push after insert on public.notifications
  for each row execute function private.push_notification();

-- Chat messages: push to everyone else in the conversation who wants it.
create or replace function private.push_message()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_conv public.conversations;
  v_sender text;
  v_household text;
  v_preview text;
  v_users_full uuid[];
  v_users_hidden uuid[];
begin
  select * into v_conv from public.conversations where id = new.conversation_id;
  select display_name into v_sender from public.profiles where id = new.sender_id;
  select name into v_household from public.households where id = v_conv.household_id;
  v_preview := case
    when new.attachment_kind = 'image' then '📷 Photo'
    when new.attachment_kind = 'audio' then '🎤 Voice message'
    else new.body end;

  with recipients as (
    select m.user_id from public.household_members m
    where m.household_id = v_conv.household_id and m.user_id <> coalesce(new.sender_id, '00000000-0000-0000-0000-000000000000')
      and (v_conv.kind = 'household' or exists (
        select 1 from public.conversation_members cm where cm.conversation_id = v_conv.id and cm.user_id = m.user_id))
  )
  select array_agg(r.user_id) filter (where coalesce(p.message_previews, true)),
         array_agg(r.user_id) filter (where not coalesce(p.message_previews, true))
    into v_users_full, v_users_hidden
  from recipients r left join public.notification_preferences p on p.user_id = r.user_id
  where coalesce(p.chat, true);

  if v_users_full is not null then
    perform private.send_push(v_users_full,
      case when v_conv.kind = 'household' then coalesce(v_sender, 'Someone') || ' · ' || coalesce(v_household, 'Family chat')
           else coalesce(v_sender, 'New message') end,
      v_preview, jsonb_build_object('link', '/chat/' || v_conv.id, 'conversation', v_conv.id));
  end if;
  if v_users_hidden is not null then
    perform private.send_push(v_users_hidden, 'OneHome', 'New message',
      jsonb_build_object('link', '/chat/' || v_conv.id, 'conversation', v_conv.id));
  end if;
  return null;
end $$;
create trigger messages_push after insert on public.messages
  for each row execute function private.push_message();

-- Read receipts update live (RLS still applies to realtime subscribers).
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.conversation_members;
  end if;
end $$;
