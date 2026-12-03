-- Documents in chat (PDFs, Word, Excel, PowerPoint, text, CSV).
-- Like photos and voice notes, they are encrypted on the phone and stored in
-- the private chat-media bucket as ciphertext. The file name and type are
-- sealed inside attachment_meta, so the server only sees the size.

alter table public.messages drop constraint if exists messages_attachment_kind_check;
alter table public.messages add constraint messages_attachment_kind_check
  check (attachment_kind is null or attachment_kind in ('image', 'audio', 'file'));

-- Push previews name the kind of message but never its content.
create or replace function private.push_message()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_conv public.conversations;
  v_sender text;
  v_household text;
  v_preview text;
  v_users uuid[];
begin
  select * into v_conv from public.conversations where id = new.conversation_id;
  select display_name into v_sender from public.profiles where id = new.sender_id;
  select name into v_household from public.households where id = v_conv.household_id;
  -- The server can't read messages, so pushes never contain them.
  v_preview := case
    when new.attachment_kind = 'image' then '📷 Photo'
    when new.attachment_kind = 'audio' then '🎤 Voice message'
    when new.attachment_kind = 'file' then '📎 Document'
    else 'New message' end;

  select array_agg(m.user_id) into v_users
  from public.household_members m
  left join public.notification_preferences p on p.user_id = m.user_id
  where m.household_id = v_conv.household_id
    and m.user_id <> coalesce(new.sender_id, '00000000-0000-0000-0000-000000000000')
    and (v_conv.kind = 'household' or exists (
      select 1 from public.conversation_members cm where cm.conversation_id = v_conv.id and cm.user_id = m.user_id))
    and coalesce(p.chat, true);

  if v_users is not null then
    perform private.send_push(v_users,
      case when v_conv.kind = 'household' then coalesce(v_sender, 'Someone') || ' · ' || coalesce(v_household, 'Family chat')
           else coalesce(v_sender, 'New message') end,
      v_preview, jsonb_build_object('link', '/chat/' || v_conv.id, 'conversation', v_conv.id));
  end if;
  return null;
end $$;
