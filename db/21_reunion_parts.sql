-- Phase 14: "Partie, Jeux, Moyen" circles for each reunion (Home page).
-- Each circle has a title and two OPTIONAL boxes: material and explication.
-- Leaders can read and write. The sub-leader can read only (needs script 18 first).
-- Safe to run more than once.
create table if not exists public.reunion_parts (
  id           uuid primary key default gen_random_uuid(),
  meeting_date date not null references public.reunions(meeting_date) on delete cascade,
  position     integer not null default 0,
  title        text,
  material     text,
  explication  text,
  created_at   timestamptz not null default now()
);
create index if not exists reunion_parts_idx on public.reunion_parts (meeting_date, position);

alter table public.reunion_parts enable row level security;
drop policy if exists "reunion_parts_leaders" on public.reunion_parts;
create policy "reunion_parts_leaders" on public.reunion_parts
  for all to authenticated using (public.is_leader()) with check (public.is_leader());
drop policy if exists "reunion_parts_sub_read" on public.reunion_parts;
create policy "reunion_parts_sub_read" on public.reunion_parts
  for select to authenticated using (public.is_subleader());

revoke all on public.reunion_parts from anon, authenticated;
grant select, insert, update, delete on public.reunion_parts to authenticated;
