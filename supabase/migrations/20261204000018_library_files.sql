-- Library photos and PDFs.
--
-- A library item can now carry one file: a photo (JPEG/PNG) or a PDF, such as
-- a scan of a vaccination card or the school term dates.
--
-- Privacy model (the same as chat documents and family memories)
--   * The file is encrypted on the phone with the family key before upload.
--     The private 'library-files' bucket only ever holds ciphertext, in a
--     folder per household and item: <household id>/<item id>/<file>.bin.
--   * The file name and type are sealed inside file_meta, so the server only
--     sees the size of the ciphertext.
--   * Who can open a file follows its library item, row by row: members of
--     the household, and only adults when the item is "Adults only". Turning
--     Adults only on later hides the file at once, because the storage rule
--     reads the item each time.
--   * Whoever added the item, or a household admin, can replace or delete
--     the file. The app removes the file before it deletes the item.

alter type public.library_kind add value if not exists 'photo';
alter type public.library_kind add value if not exists 'pdf';

alter table public.library_items
  add column file_path text,
  add column file_key_version integer,
  -- Encrypted JSON: { name, mimeType, size }.
  add column file_meta text,
  add constraint library_items_file_path_check check (
    file_path is null or (
      char_length(file_path) <= 200
      and file_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[a-z0-9-]{1,40}\.bin$'
      and split_part(file_path, '/', 1) = household_id::text
      and split_part(file_path, '/', 2) = id::text)),
  add constraint library_items_file_key_check check ((file_path is null) = (file_key_version is null) and (file_key_version is null or file_key_version > 0)),
  add constraint library_items_file_meta_check check (file_meta is null or char_length(file_meta) <= 2000);

grant update (file_path, file_key_version, file_meta) on public.library_items to authenticated;

drop trigger if exists library_items_sealed on public.library_items;
create trigger library_items_sealed before insert or update on public.library_items
  for each row execute function private.require_sealed('title', 'body', 'url', 'file_meta');

-- ---------------------------------------------------------------------------
-- Storage: private bucket that only accepts encrypted bytes
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('library-files', 'library-files', false, 15728640, array['application/octet-stream'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- The library item a storage path belongs to, or null when the path isn't <household>/<item>/<file>.
create or replace function private.library_file_item(p_name text)
returns public.library_items language plpgsql stable security definer set search_path = '' as $$
declare
  v_household uuid;
  v_item uuid;
  v_row public.library_items;
begin
  begin
    v_household := split_part(p_name, '/', 1)::uuid;
    v_item := split_part(p_name, '/', 2)::uuid;
  exception when others then
    return null;
  end;
  select * into v_row from public.library_items i where i.id = v_item and i.household_id = v_household;
  return v_row;
end $$;

-- Read: a member who can see the item (adults only when it is Adults only).
create or replace function private.can_read_library_file(p_name text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare
  v_row public.library_items := private.library_file_item(p_name);
begin
  if v_row.id is null then return false; end if;
  return private.is_member(v_row.household_id) and (not v_row.adults_only or private.is_adult(v_row.household_id));
end $$;

-- Upload and delete: whoever added the item, or an admin, while still able to contribute.
create or replace function private.can_write_library_file(p_name text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare
  v_row public.library_items := private.library_file_item(p_name);
begin
  if v_row.id is null then return false; end if;
  return (v_row.created_by = (select auth.uid()) and private.can_contribute(v_row.household_id))
      or private.is_admin(v_row.household_id);
end $$;

grant execute on function private.library_file_item, private.can_read_library_file, private.can_write_library_file to authenticated;

create policy library_files_read on storage.objects for select to authenticated
  using (bucket_id = 'library-files' and private.can_read_library_file(name));
create policy library_files_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'library-files' and owner_id = (select auth.uid())::text
    and private.can_write_library_file(name));
create policy library_files_delete on storage.objects for delete to authenticated
  using (bucket_id = 'library-files' and private.can_write_library_file(name));
