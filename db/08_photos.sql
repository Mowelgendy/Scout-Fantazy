-- Phase 6: private photo bucket.
-- Photos live in a PRIVATE bucket called "photos". Logged-in people can read them
-- (through short-lived signed links); only leaders can add, replace or remove them.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 524288, array['image/jpeg'])
on conflict (id) do update
  set public = false, file_size_limit = 524288, allowed_mime_types = array['image/jpeg'];

drop policy if exists "photos_read"   on storage.objects;
drop policy if exists "photos_insert" on storage.objects;
drop policy if exists "photos_update" on storage.objects;
drop policy if exists "photos_delete" on storage.objects;

create policy "photos_read" on storage.objects
  for select to authenticated using (bucket_id = 'photos');
create policy "photos_insert" on storage.objects
  for insert to authenticated with check (bucket_id = 'photos' and public.is_leader());
create policy "photos_update" on storage.objects
  for update to authenticated using (bucket_id = 'photos' and public.is_leader())
  with check (bucket_id = 'photos' and public.is_leader());
create policy "photos_delete" on storage.objects
  for delete to authenticated using (bucket_id = 'photos' and public.is_leader());
