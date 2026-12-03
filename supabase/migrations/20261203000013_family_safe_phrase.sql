-- Family safe phrase.
--
-- The 20-character recovery key was too much for families to keep track of.
-- Instead, each family picks a safe phrase of a few words that everyone
-- knows. It is stored here sealed with the family key, so every family phone
-- can read it but the server can't. Each phone then locks its owner's
-- private-key backup (user_keys.backup) with the phrase, using scrypt so
-- guesses are slow. Typing the phrase on a new phone unlocks it.
--
-- Old recovery-key backups keep working until the family sets a phrase; the
-- backup's first byte says which kind it is.

create table public.household_safe_phrases (
  household_id uuid primary key references public.households (id) on delete cascade,
  -- oh1.<key version>.<base64>, sealed with the family key.
  phrase text not null check (char_length(phrase) <= 600 and phrase ~ '^oh1\.\d{1,6}\.[A-Za-z0-9+/]+={0,2}$'),
  set_by uuid references auth.users (id) on delete set null default auth.uid(),
  updated_at timestamptz not null default now()
);

alter table public.household_safe_phrases enable row level security;
revoke all on public.household_safe_phrases from anon, authenticated;
grant select, insert, update on public.household_safe_phrases to authenticated;

-- Every member can read it (they need it to lock their own backup).
create policy safe_phrase_select on public.household_safe_phrases for select to authenticated
  using (household_id in (select private.my_household_ids()));
-- Grown-ups set and change it.
create policy safe_phrase_insert on public.household_safe_phrases for insert to authenticated
  with check (
    set_by = (select auth.uid())
    and private.has_role(household_id, array['owner', 'admin', 'adult']::public.household_role[])
  );
create policy safe_phrase_update on public.household_safe_phrases for update to authenticated
  using (private.has_role(household_id, array['owner', 'admin', 'adult']::public.household_role[]))
  with check (
    set_by = (select auth.uid())
    and private.has_role(household_id, array['owner', 'admin', 'adult']::public.household_role[])
  );

create or replace function private.touch_safe_phrase()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger household_safe_phrases_touch before insert or update on public.household_safe_phrases
  for each row execute function private.touch_safe_phrase();

-- Phones re-lock their backup as soon as the phrase changes.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.household_safe_phrases;
  end if;
end $$;
