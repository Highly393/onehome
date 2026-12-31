-- Chat attachments, replies, storage access and push notifications.
begin;
-- These tests cover access rules, not encryption (see 009), so they write
-- readable fixtures; the ciphertext checks are switched off for this transaction.
alter table public.events disable trigger events_sealed;
alter table public.tasks disable trigger tasks_sealed;
alter table public.shopping_lists disable trigger shopping_lists_sealed;
alter table public.shopping_items disable trigger shopping_items_sealed;
alter table public.reminders disable trigger reminders_sealed;
alter table public.announcements disable trigger announcements_sealed;
alter table public.messages disable trigger messages_sealed;
alter table public.library_items disable trigger library_items_sealed;
alter table public.meal_plans disable trigger meal_plans_sealed;
create extension if not exists pgtap with schema extensions;
select plan(16);

insert into auth.users (id, email, raw_user_meta_data, aud, role) values
  ('40000000-0000-0000-0000-00000000000a', 'c1@test.dev', '{"display_name":"Mum"}', 'authenticated', 'authenticated'),
  ('40000000-0000-0000-0000-00000000000b', 'c2@test.dev', '{"display_name":"Dad"}', 'authenticated', 'authenticated'),
  ('40000000-0000-0000-0000-00000000000c', 'c3@test.dev', '{"display_name":"Teen"}', 'authenticated', 'authenticated'),
  ('40000000-0000-0000-0000-00000000000d', 'c4@test.dev', '{"display_name":"Outsider"}', 'authenticated', 'authenticated');

create function pg_temp.login(p uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;
create temp table ctx (k text primary key, v text) on commit drop;
grant all on ctx to authenticated;
create function pg_temp.v(p text) returns uuid language sql as $$ select v::uuid from ctx where k = p $$;
create function pg_temp.pushes() returns setof jsonb language sql security definer as $$
  select jsonb_array_elements(convert_from(body, 'utf8')::jsonb) from net.http_request_queue
$$;
grant execute on function pg_temp.pushes to authenticated;

select pg_temp.login('40000000-0000-0000-0000-00000000000a');
insert into ctx values ('H', public.create_household('Media family')::text);
insert into ctx select 'i1', code from public.create_invitation(pg_temp.v('H'), 'admin');
insert into ctx select 'i2', code from public.create_invitation(pg_temp.v('H'), 'teen');
select pg_temp.login('40000000-0000-0000-0000-00000000000b');
select public.accept_invitation((select v from ctx where k = 'i1'));
select pg_temp.login('40000000-0000-0000-0000-00000000000c');
select public.accept_invitation((select v from ctx where k = 'i2'));

select pg_temp.login('40000000-0000-0000-0000-00000000000a');
insert into ctx values ('C', public.household_conversation(pg_temp.v('H'))::text);
insert into ctx values ('D', public.start_direct_conversation(pg_temp.v('H'), '40000000-0000-0000-0000-00000000000b')::text);

-- Push tokens
select pg_temp.login('40000000-0000-0000-0000-00000000000b');
select lives_ok($$ select public.register_push_token('ExponentPushToken[dad-device-token-123]', 'ios') $$, 'member registers a device');
select pg_temp.login('40000000-0000-0000-0000-00000000000c');
select public.register_push_token('ExponentPushToken[teen-device-token-1]', 'android');
select is((select count(*)::int from public.push_tokens), 1, 'people only see their own devices');
select throws_ok($$ select public.register_push_token('not-a-token', 'ios') $$, '23514', null, 'malformed tokens are rejected');

-- Messages with attachments and replies
select pg_temp.login('40000000-0000-0000-0000-00000000000a');
select lives_ok($$ insert into public.messages (conversation_id, attachment_path, attachment_kind) values (pg_temp.v('C'), pg_temp.v('C') || '/photo.jpg', 'image') $$,
  'photo without text is allowed');
select throws_ok($$ insert into public.messages (conversation_id, attachment_path, attachment_kind) values (pg_temp.v('C'), pg_temp.v('D') || '/x.jpg', 'image') $$,
  '42501', null, 'attachment must be in this conversation''s folder');
select throws_ok($$ insert into public.messages (conversation_id, body) values (pg_temp.v('C'), '') $$, '23514', null, 'empty message rejected');
insert into public.messages (conversation_id, body) values (pg_temp.v('D'), 'secret plan');
select throws_ok($$ insert into public.messages (conversation_id, body, reply_to) values (pg_temp.v('C'), 'hi',
  (select id from public.messages where body = 'secret plan')) $$, '23514', null, 'cannot reply across conversations');

-- Push fan-out
select ok(exists (select 1 from pg_temp.pushes() p where p ->> 'to' = 'ExponentPushToken[teen-device-token-1]' and p ->> 'body' = '📷 Photo'),
  'household photo pushed to teen');
select ok(not exists (select 1 from pg_temp.pushes() p where p ->> 'to' = 'ExponentPushToken[teen-device-token-1]' and p -> 'data' ->> 'conversation' = pg_temp.v('D')::text),
  'private message never pushed to a non-participant');
select ok(exists (select 1 from pg_temp.pushes() p where p ->> 'to' = 'ExponentPushToken[dad-device-token-123]' and p ->> 'body' = 'New message' and p -> 'data' ->> 'conversation' = pg_temp.v('D')::text),
  'private message pushed to the other participant, without its text');

select pg_temp.login('40000000-0000-0000-0000-00000000000c');
insert into public.notification_preferences (user_id) values ('40000000-0000-0000-0000-00000000000c') on conflict do nothing;
update public.notification_preferences set message_previews = false where user_id = '40000000-0000-0000-0000-00000000000c';
select pg_temp.login('40000000-0000-0000-0000-00000000000a');
insert into public.messages (conversation_id, body) values (pg_temp.v('C'), 'dinner is ready');
select ok(exists (select 1 from pg_temp.pushes() p where p ->> 'to' = 'ExponentPushToken[teen-device-token-1]' and p ->> 'body' = 'New message'),
  'preview hidden when previews are off');
select ok(not exists (select 1 from pg_temp.pushes() p where p ->> 'body' = 'dinner is ready' and p ->> 'to' = 'ExponentPushToken[teen-device-token-1]'),
  'message text not sent when previews are off');

-- Storage policies
select pg_temp.login('40000000-0000-0000-0000-00000000000c');
select lives_ok($$ insert into storage.objects (bucket_id, name, owner_id) values ('chat-media', pg_temp.v('C') || '/teen.jpg', '40000000-0000-0000-0000-00000000000c') $$,
  'member uploads into the household chat folder');
select throws_ok($$ insert into storage.objects (bucket_id, name, owner_id) values ('chat-media', pg_temp.v('D') || '/peek.jpg', '40000000-0000-0000-0000-00000000000c') $$,
  '42501', null, 'cannot upload into someone else''s private chat');
select pg_temp.login('40000000-0000-0000-0000-00000000000d');
select is((select count(*)::int from storage.objects where bucket_id = 'chat-media'), 0, 'outsider sees no chat files');
select pg_temp.login('40000000-0000-0000-0000-00000000000b');
select is((select count(*)::int from storage.objects where bucket_id = 'chat-media'), 1, 'member sees household chat files');

select * from finish();
rollback;
