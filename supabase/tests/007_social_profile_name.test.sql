begin;
create extension if not exists pgtap with schema extensions;
select plan(4);

insert into auth.users (id, email, raw_user_meta_data, aud, role) values
  ('70000000-0000-0000-0000-000000000001', 'g@example.com', '{"full_name":"Layla Haddad","name":"Layla H"}', 'authenticated', 'authenticated'),
  ('70000000-0000-0000-0000-000000000002', 'a@example.com', '{"name":"Omar"}', 'authenticated', 'authenticated'),
  ('70000000-0000-0000-0000-000000000003', 'plain.user@example.com', '{}', 'authenticated', 'authenticated'),
  ('70000000-0000-0000-0000-000000000004', 'e@example.com', '{"display_name":"Chosen","full_name":"Other"}', 'authenticated', 'authenticated');

select is((select display_name from public.profiles where id = '70000000-0000-0000-0000-000000000001'), 'Layla Haddad', 'Google full_name is used');
select is((select display_name from public.profiles where id = '70000000-0000-0000-0000-000000000002'), 'Omar', 'name is used when there is no full_name');
select is((select display_name from public.profiles where id = '70000000-0000-0000-0000-000000000003'), 'plain.user', 'falls back to the email prefix');
select is((select display_name from public.profiles where id = '70000000-0000-0000-0000-000000000004'), 'Chosen', 'display_name from email sign-up wins');

select * from finish();
rollback;
