-- Phase 15: "The Hacker - Habillage" page (leader dashboard).
-- One video (uploaded file OR a link) + a list of missions with a "done" tick.
-- Leaders only. Equipiers and the sub-leader get nothing yet.
-- Safe to run more than once.

create table if not exists public.hacker (
  id          integer primary key check (id = 1),
  video_path  text,          -- file in the private "hacker" bucket
  video_name  text,
  video_size  bigint,
  video_url   text,          -- or a link (YouTube or a direct video link)
  updated_at  timestamptz not null default now()
);
insert into public.hacker (id) values (1) on conflict (id) do nothing;

create table if not exists public.hacker_missions (
  id          uuid primary key default gen_random_uuid(),
  position    integer not null default 0,
  title       text,
  description text,
  done        boolean not null default false,
  created_at  timestamptz not null default now()
);

alter table public.hacker enable row level security;
alter table public.hacker_missions enable row level security;
drop policy if exists "hacker_leaders" on public.hacker;
create policy "hacker_leaders" on public.hacker
  for all to authenticated using (public.is_leader()) with check (public.is_leader());
drop policy if exists "hacker_missions_leaders" on public.hacker_missions;
create policy "hacker_missions_leaders" on public.hacker_missions
  for all to authenticated using (public.is_leader()) with check (public.is_leader());

revoke all on public.hacker, public.hacker_missions from anon, authenticated;
grant select, insert, update, delete on public.hacker, public.hacker_missions to authenticated;

-- Private video bucket, 50 MB per file (Supabase free plan limit).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('hacker', 'hacker', false, 52428800, array['video/mp4','video/webm','video/quicktime','video/x-m4v','video/3gpp'])
on conflict (id) do update
  set public = false, file_size_limit = 52428800,
      allowed_mime_types = array['video/mp4','video/webm','video/quicktime','video/x-m4v','video/3gpp'];

drop policy if exists "hacker_files_leaders" on storage.objects;
create policy "hacker_files_leaders" on storage.objects
  for all to authenticated
  using (bucket_id = 'hacker' and public.is_leader())
  with check (bucket_id = 'hacker' and public.is_leader());
