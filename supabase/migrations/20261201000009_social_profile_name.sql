-- Google and Apple sign-in: new profiles take the name the provider shares
-- (full_name / name), falling back to the email prefix as before.
create or replace function private.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_name text := coalesce(
    nullif(btrim(coalesce(v_meta ->> 'display_name', '')), ''),
    nullif(btrim(coalesce(v_meta ->> 'full_name', '')), ''),
    nullif(btrim(coalesce(v_meta ->> 'name', '')), '')
  );
begin
  insert into public.profiles (id, display_name)
  values (new.id, left(coalesce(v_name, split_part(coalesce(new.email, 'Member'), '@', 1), 'Member'), 60));
  return new;
end $$;
