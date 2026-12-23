-- Library photos and PDFs: encrypted file details, files only in their own
-- item's folder, and downloads that follow the item (Adults only included).
begin;
create extension if not exists pgtap with schema extensions;
select plan(22);

insert into auth.users (id, email, raw_user_meta_data, aud, role) values
  ('b1000000-0000-0000-0000-00000000000a', 'l1@test.dev', '{"display_name":"Mum"}', 'authenticated', 'authenticated'),
  ('b1000000-0000-0000-0000-00000000000b', 'l2@test.dev', '{"display_name":"Teen"}', 'authenticated', 'authenticated'),
  ('b1000000-0000-0000-0000-00000000000c', 'l3@test.dev', '{"display_name":"Dad"}', 'authenticated', 'authenticated'),
  ('b1000000-0000-0000-0000-00000000000d', 'l4@test.dev', '{"display_name":"Stranger"}', 'authenticated', 'authenticated');

create function pg_temp.login(p uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true),
         set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
$$;
create temp table ctx (k text primary key, v text) on commit drop;
grant all on ctx to authenticated;
create function pg_temp.v(p text) returns uuid language sql as $$ select v::uuid from ctx where k = p $$;
create function pg_temp.path(h text, i text, f text) returns text language sql as $$ select pg_temp.v(h) || '/' || pg_temp.v(i) || '/' || f $$;

select pg_temp.login('b1000000-0000-0000-0000-00000000000a');
insert into ctx values ('H', public.create_household('Library family')::text);
insert into ctx select 'i1', code from public.create_invitation(pg_temp.v('H'), 'teen');
insert into ctx select 'i2', code from public.create_invitation(pg_temp.v('H'), 'adult');
select pg_temp.login('b1000000-0000-0000-0000-00000000000b');
select public.accept_invitation((select v from ctx where k = 'i1'));
select pg_temp.login('b1000000-0000-0000-0000-00000000000c');
select public.accept_invitation((select v from ctx where k = 'i2'));

-- Items -----------------------------------------------------------------------
select pg_temp.login('b1000000-0000-0000-0000-00000000000a');
select lives_ok(format($$ insert into public.library_items (household_id, kind, title) values (%L, 'pdf', 'oh1.1.VGVybQ==') $$, pg_temp.v('H')),
  'a PDF item can be added');
insert into ctx select 'P', id::text from public.library_items where kind = 'pdf';
select lives_ok(format($$ insert into public.library_items (household_id, kind, title, adults_only) values (%L, 'photo', 'oh1.1.UGFzcw==', true) $$, pg_temp.v('H')),
  'an adults-only photo item can be added');
insert into ctx select 'A', id::text from public.library_items where kind = 'photo';

select throws_ok(format($$ update public.library_items set file_path = %L, file_key_version = 1, file_meta = '{"name":"term.pdf"}' where id = %L $$,
  pg_temp.path('H', 'P', 'f1.bin'), pg_temp.v('P')), '22023', null, 'a readable file name is rejected');
select lives_ok(format($$ update public.library_items set file_path = %L, file_key_version = 1, file_meta = 'oh1.1.bWV0YQ==' where id = %L $$,
  pg_temp.path('H', 'P', 'f1.bin'), pg_temp.v('P')), 'an encrypted file is recorded on its item');
select throws_ok(format($$ update public.library_items set file_path = %L, file_key_version = 1 where id = %L $$,
  pg_temp.path('H', 'A', 'f2.bin'), pg_temp.v('P')), '23514', null, 'a file path must be in its own item''s folder');
select throws_ok(format($$ update public.library_items set file_path = %L, file_key_version = null where id = %L $$,
  pg_temp.path('H', 'P', 'f3.bin'), pg_temp.v('P')), '23514', null, 'a file needs the key version it was sealed with');
select throws_ok(format($$ update public.library_items set file_path = %L, file_key_version = 1 where id = %L $$,
  pg_temp.v('H') || '/' || pg_temp.v('P') || '/../x.pdf', pg_temp.v('P')), '23514', null, 'file names are neutral .bin names');

-- Storage uploads -------------------------------------------------------------
select lives_ok(format($$ insert into storage.objects (bucket_id, name, owner_id) values ('library-files', %L, 'b1000000-0000-0000-0000-00000000000a') $$,
  pg_temp.path('H', 'P', 'f1.bin')), 'upload into my item''s folder');
select lives_ok(format($$ insert into storage.objects (bucket_id, name, owner_id) values ('library-files', %L, 'b1000000-0000-0000-0000-00000000000a') $$,
  pg_temp.path('H', 'A', 'f2.bin')), 'upload into my adults-only item''s folder');
select throws_ok($$ insert into storage.objects (bucket_id, name, owner_id) values ('library-files', 'not-a-folder/x.bin', 'b1000000-0000-0000-0000-00000000000a') $$,
  '42501', null, 'no uploads outside an item folder');
select throws_ok(format($$ insert into storage.objects (bucket_id, name, owner_id) values ('library-files', %L, 'b1000000-0000-0000-0000-00000000000a') $$,
  pg_temp.v('H') || '/' || gen_random_uuid() || '/x.bin'), '42501', null, 'no uploads for an item that doesn''t exist');

select pg_temp.login('b1000000-0000-0000-0000-00000000000b');
select throws_ok(format($$ insert into storage.objects (bucket_id, name, owner_id) values ('library-files', %L, 'b1000000-0000-0000-0000-00000000000b') $$,
  pg_temp.path('H', 'P', 'teen.bin')), '42501', null, 'a teen can''t upload into someone else''s item');

-- Downloads follow the item -----------------------------------------------------
select is((select count(*)::int from storage.objects where bucket_id = 'library-files'), 1, 'a teen downloads the family PDF but not the adults-only photo');
select pg_temp.login('b1000000-0000-0000-0000-00000000000c');
select is((select count(*)::int from storage.objects where bucket_id = 'library-files'), 2, 'another adult downloads both');
select pg_temp.login('b1000000-0000-0000-0000-00000000000d');
select is((select count(*)::int from storage.objects where bucket_id = 'library-files'), 0, 'an outsider downloads nothing');
select throws_ok(format($$ insert into storage.objects (bucket_id, name, owner_id) values ('library-files', %L, 'b1000000-0000-0000-0000-00000000000d') $$,
  pg_temp.path('H', 'P', 'evil.bin')), '42501', null, 'an outsider can''t upload into a family item');

select pg_temp.login('b1000000-0000-0000-0000-00000000000a');
update public.library_items set adults_only = true where id = pg_temp.v('P');
select pg_temp.login('b1000000-0000-0000-0000-00000000000b');
select is((select count(*)::int from storage.objects where bucket_id = 'library-files'), 0, 'turning on Adults only hides the file from a teen at once');

-- Deletes -----------------------------------------------------------------------
-- Supabase blocks deleting file rows with SQL. This is the switch its Storage API
-- uses, so the access rules underneath can be tested.
select set_config('storage.allow_delete_query', 'true', true);
select pg_temp.login('b1000000-0000-0000-0000-00000000000c');
delete from storage.objects where bucket_id = 'library-files' and name = pg_temp.path('H', 'P', 'f1.bin');
select pg_temp.login('b1000000-0000-0000-0000-00000000000a');
select is((select count(*)::int from storage.objects where bucket_id = 'library-files'), 2, 'another adult can''t delete my file');
delete from storage.objects where bucket_id = 'library-files' and name = pg_temp.path('H', 'P', 'f1.bin');
select is((select count(*)::int from storage.objects where bucket_id = 'library-files'), 1, 'I can delete my own file');

-- Editing the file columns ------------------------------------------------------
select pg_temp.login('b1000000-0000-0000-0000-00000000000c');
update public.library_items set file_path = null, file_key_version = null, file_meta = null where id = pg_temp.v('P');
select pg_temp.login('b1000000-0000-0000-0000-00000000000a');
select isnt((select file_path from public.library_items where id = pg_temp.v('P')), null, 'another adult can''t change my item''s file');
select lives_ok(format($$ update public.library_items set file_path = null, file_key_version = null, file_meta = null where id = %L $$, pg_temp.v('P')),
  'I can take the file off my item');
select is((select count(*)::int from public.library_items where kind in ('photo', 'pdf')), 2, 'photo and PDF items are listed');

select * from finish();
rollback;
