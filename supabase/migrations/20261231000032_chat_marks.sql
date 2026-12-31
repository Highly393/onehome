-- Chat reactions, poll votes and pinned messages.
--
-- One small table of marks on a message. Who marked which message is visible to
-- the server (it needs that to decide who may read it); what the mark says (the
-- emoji, the chosen poll option) is encrypted on the phone like message text.

create table public.message_marks (
  message_id uuid not null references public.messages (id) on delete cascade,
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null check (kind in ('reaction', 'vote', 'pin')),
  value text not null check (char_length(value) <= 300),
  created_at timestamptz not null default now(),
  -- One reaction and one vote per person on a message.
  primary key (message_id, user_id, kind)
);
create index message_marks_conversation_idx on public.message_marks (conversation_id, created_at);
create index message_marks_user_idx on public.message_marks (user_id);
-- A message is pinned once, whoever pinned it.
create unique index message_marks_one_pin on public.message_marks (message_id) where kind = 'pin';

alter table public.message_marks enable row level security;
revoke all on public.message_marks from anon, authenticated;
grant select, delete on public.message_marks to authenticated;
grant insert (message_id, conversation_id, user_id, kind, value) on public.message_marks to authenticated;
grant update (value) on public.message_marks to authenticated;

-- The conversation always comes from the message, whatever the phone sends.
create or replace function private.place_message_mark()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    select m.conversation_id into new.conversation_id from public.messages m where m.id = new.message_id;
    new.created_at := now();
  end if;
  perform private.check_rate('message_mark', 60, 60);
  return new;
end $$;
revoke execute on function private.place_message_mark() from public, anon, authenticated;
create trigger message_marks_place before insert or update on public.message_marks
  for each row execute function private.place_message_mark();
create trigger message_marks_sealed before insert or update on public.message_marks
  for each row execute function private.require_sealed('value');

create policy message_marks_select on public.message_marks for select to authenticated
  using (private.can_access_conversation(conversation_id));
create policy message_marks_insert on public.message_marks for insert to authenticated
  with check (user_id = (select auth.uid()) and private.can_access_conversation(conversation_id));
create policy message_marks_update on public.message_marks for update to authenticated
  using (user_id = (select auth.uid()) and private.can_access_conversation(conversation_id))
  with check (user_id = (select auth.uid()));
-- Your own reaction or vote; anyone in the chat can unpin.
create policy message_marks_delete on public.message_marks for delete to authenticated
  using (private.can_access_conversation(conversation_id) and (user_id = (select auth.uid()) or kind = 'pin'));

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.message_marks;
  end if;
end $$;

-- Download my data includes my reactions, votes and pins.
do $$
declare v_def text;
begin
  select pg_get_functiondef('public.export_my_data'::regproc) into v_def;
  if position('message_marks' in v_def) = 0 then
    v_def := replace(v_def, $r$'library_items'$r$,
      $r$'message_marks', coalesce((select jsonb_agg(jsonb_build_object('message_id', k.message_id, 'kind', k.kind, 'value', k.value, 'created_at', k.created_at))
      from public.message_marks k where k.user_id = v_uid), '[]'),
    'library_items'$r$);
    execute v_def;
  end if;
end $$;
