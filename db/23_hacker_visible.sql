-- Phase 16: show "The Hacker" to equipiers as the UNKNOWN button.
-- Leaders choose when it is visible (switch on the leader page "The Hacker").
-- Equipiers can only READ, and only while the switch is on. Sub-leader sees nothing.
-- Run script 22 first. Safe to run more than once.
alter table public.hacker add column if not exists visible boolean not null default false;

drop policy if exists "hacker_equipiers_read" on public.hacker;
create policy "hacker_equipiers_read" on public.hacker
  for select to authenticated
  using (visible = true and not public.is_subleader());

drop policy if exists "hacker_missions_equipiers_read" on public.hacker_missions;
create policy "hacker_missions_equipiers_read" on public.hacker_missions
  for select to authenticated
  using (not public.is_subleader() and exists (select 1 from public.hacker h where h.id = 1 and h.visible = true));

drop policy if exists "hacker_files_equipiers_read" on storage.objects;
create policy "hacker_files_equipiers_read" on storage.objects
  for select to authenticated
  using (bucket_id = 'hacker' and not public.is_subleader()
         and exists (select 1 from public.hacker h where h.id = 1 and h.visible = true));
