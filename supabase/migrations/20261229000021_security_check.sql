-- Gaps found by the security check on 29 December 2026.
-- Nothing here changes what a signed-in family member can see or do.

-- ---------------------------------------------------------------------------
-- Signed-out visitors get no table access at all
-- ---------------------------------------------------------------------------
-- Five tables (food profiles, meal plans, options and votes, locations) still
-- had Supabase's default grants. Row-level security already returned nothing to
-- a visitor; this makes the grant itself say no, like on every other table.
revoke all on all tables in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;

-- TRUNCATE isn't covered by row-level security, and the app never uses these.
revoke truncate, references, trigger on all tables in schema public from authenticated;

-- ---------------------------------------------------------------------------
-- Missing limits
-- ---------------------------------------------------------------------------
create trigger throttle_shopping_lists before insert on public.shopping_lists
  for each row execute function private.throttle('content', '200', '60');

-- Uploads had a size limit per file but no limit on how many. The Storage API
-- checks the policy in a transaction it rolls back, so events written by
-- private.check_rate would be lost. Count the person's stored files instead.
create or replace function private.may_upload()
returns boolean language sql stable security definer set search_path = '' as $$
  select count(*) < 300 from storage.objects o
  where o.owner_id = (select auth.uid())::text
    and o.created_at > now() - interval '1 hour';
$$;
revoke all on function private.may_upload() from public, anon;
grant execute on function private.may_upload() to authenticated;

-- Restrictive: applies on top of each bucket's own upload policy.
create policy upload_limit on storage.objects as restrictive
  for insert to authenticated with check (private.may_upload());
