-- Signed-out visitors, and the limits on lists and uploads.
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

insert into auth.users (id, email, raw_user_meta_data, aud, role) values
  ('c2100000-0000-0000-0000-00000000000a', 's1@test.dev', '{"display_name":"Owner"}', 'authenticated', 'authenticated'),
  ('c2100000-0000-0000-0000-00000000000b', 's2@test.dev', '{"display_name":"Adult"}', 'authenticated', 'authenticated');

create function pg_temp.login(p uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;
create temp table ctx (k text primary key, v text) on commit drop;
grant all on ctx to authenticated;
create function pg_temp.v(p text) returns uuid language sql as $$ select v::uuid from ctx where k = p $$;

select is((select count(*)::int from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'm', 'p')
  and has_table_privilege('anon', c.oid, 'select, insert, update, delete, truncate')), 0, 'signed-out visitors have no access to any table');
select is((select count(*)::int from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
  and has_table_privilege('authenticated', c.oid, 'truncate')), 0, 'nobody signed in can empty a table');

select pg_temp.login('c2100000-0000-0000-0000-00000000000a');
insert into ctx values ('H', public.create_household('Limits family')::text);
insert into ctx select 'code', code from public.create_invitation(pg_temp.v('H'), 'adult');
select pg_temp.login('c2100000-0000-0000-0000-00000000000b');
select public.accept_invitation((select v from ctx where k = 'code'));

-- Lists
select pg_temp.login('c2100000-0000-0000-0000-00000000000a');
select lives_ok($$ insert into public.shopping_lists (household_id, name) select pg_temp.v('H'), 'oh1.1.TGlzdA==' from generate_series(1, 200) g $$, '200 lists in a minute are allowed');
select throws_ok($$ insert into public.shopping_lists (household_id, name) values (pg_temp.v('H'), 'oh1.1.TW9yZQ==') $$, 'P0429', null, 'the next one is rejected');

-- Uploads
insert into ctx values ('C', public.household_conversation(pg_temp.v('H'))::text);
create function pg_temp.upload(p text) returns void language sql as $$
  insert into storage.objects (bucket_id, name, owner_id)
  values ('chat-media', pg_temp.v('C') || '/' || p, (select auth.uid())::text);
$$;
select lives_ok($$ select pg_temp.upload('first.jpg') $$, 'a normal upload works');
reset role;
insert into storage.objects (bucket_id, name, owner_id)
  select 'chat-media', pg_temp.v('C') || '/bulk-' || g, 'c2100000-0000-0000-0000-00000000000a' from generate_series(1, 299) g;
select pg_temp.login('c2100000-0000-0000-0000-00000000000a');
select throws_ok($$ select pg_temp.upload('flood.jpg') $$, '42501', null, 'the 301st upload in an hour is rejected');
select pg_temp.login('c2100000-0000-0000-0000-00000000000b');
select lives_ok($$ select pg_temp.upload('mine.jpg') $$, 'the limit is per person');
reset role;
update storage.objects set created_at = now() - interval '2 hours' where name like '%/bulk-%';
select pg_temp.login('c2100000-0000-0000-0000-00000000000a');
select lives_ok($$ select pg_temp.upload('later.jpg') $$, 'uploads work again an hour later');

select * from finish();
rollback;
