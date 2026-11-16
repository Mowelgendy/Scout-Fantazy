-- Phase 12: SUB-LEADER account (read-only, limited).
-- Safe to run more than once. Existing leaders and equipiers are not changed.
--
-- A sub-leader can READ only:
--   * reunions (date, theme, note, prep date) and their timetable
--   * the Chefs list (name, role, phone, photo) and each chef's attendance numbers - never the notes/descriptions
--   * the Year plan, except the "Plan de motivation des chefs" circles
-- A sub-leader can WRITE nothing.

-- 1. Who is a sub-leader (nobody can read or write this table through the app API)
create table if not exists public.subleaders (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table public.subleaders enable row level security;
revoke all on public.subleaders from anon, authenticated;

create or replace function public.is_subleader()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.subleaders where user_id = auth.uid());
$$;
revoke all on function public.is_subleader() from public, anon;
grant execute on function public.is_subleader() to authenticated;

-- 2. Read-only access (SELECT only) to the three leaders-only areas
do $$
declare t text;
begin
  foreach t in array array['reunions','timetable_rows','year_plan'] loop
    execute format('drop policy if exists "%1$s_sub_read" on public.%1$s', t);
    execute format('create policy "%1$s_sub_read" on public.%1$s for select to authenticated using (public.is_subleader())', t);
  end loop;
end $$;

drop policy if exists "year_plan_items_sub_read" on public.year_plan_items;
create policy "year_plan_items_sub_read" on public.year_plan_items
  for select to authenticated using (public.is_subleader() and section <> 'motivation');

-- 3. Chefs: two small views, so the private columns (note, description) are never exposed
create or replace view public.chef_sub_directory
with (security_invoker = false) as
select c.id, c.name, c.role, c.phone, c.photo_path, c.is_legion, c.sort_order
from public.chefs c
where c.active and public.is_subleader();

create or replace view public.chef_sub_attendance
with (security_invoker = false) as
select c.id as chef_id,
       a.kind,
       count(*) filter (where a.status in ('present','late')) as attended,
       count(*) filter (where a.status = 'late')              as late,
       count(*) filter (where a.status = 'excused')           as excused,
       count(*) filter (where a.status = 'absent')            as absent
from public.chefs c
left join public.chef_attendance a on a.chef_id = c.id
where c.active and not c.is_legion and public.is_subleader()
group by c.id, a.kind;

revoke all on public.chef_sub_directory, public.chef_sub_attendance from anon, authenticated;
grant select on public.chef_sub_directory, public.chef_sub_attendance to authenticated;

-- 4. Photos: keep the normal rule from script 15 (every logged-in user can see photos through signed links,
--    chef photos included), so equipiers keep seeing the chefs' photos and the sub-leader can see them too.
drop policy if exists "photos_read" on storage.objects;
create policy "photos_read" on storage.objects
  for select to authenticated using (bucket_id = 'photos');

-- 5. After running this script, create the sub-leader login in Authentication > Users
--    (Auto confirm on), then run, with the real email:
--      insert into public.subleaders (user_id) select id from auth.users where email = 'subleader@example.com';
