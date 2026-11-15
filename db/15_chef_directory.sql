-- Chefs page for equipiers: shows ONLY photo, name, role and phone (never notes or attendance),
-- in the order the leaders arrange. Safe to run more than once.

alter table public.chefs add column if not exists sort_order integer not null default 0;

-- A deliberately limited view. It runs with the owner's rights so equipiers can read these
-- four columns, but the chefs table itself stays leaders-only.
create or replace view public.chef_directory
with (security_invoker = false) as
select id, name, role, phone, photo_path, is_legion, sort_order
from public.chefs
where active;

revoke all on public.chef_directory from anon, authenticated;
grant select on public.chef_directory to authenticated;

-- Chef photos are now shown to equipiers too, so the photo folder rule goes back to the normal one.
drop policy if exists "photos_read" on storage.objects;
create policy "photos_read" on storage.objects
  for select to authenticated using (bucket_id = 'photos');
