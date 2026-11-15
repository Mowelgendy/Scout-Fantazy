-- Phase 10: Home page + Chefs (LEADERS ONLY).
-- Safe to run more than once. Does not touch any existing table.

-- 1. Chefs ---------------------------------------------------------------
create table if not exists public.chefs (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  role        text,
  phone       text,
  note        text,
  photo_path  text,
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

-- 2. One row per reunion (its date, its Preparation day date, the after-reunion note)
create table if not exists public.reunions (
  meeting_date date primary key,
  prep_date    date,
  note         text,
  updated_at   timestamptz not null default now()
);

-- 3. Timetable rows of a reunion
create table if not exists public.timetable_rows (
  id            uuid primary key default gen_random_uuid(),
  meeting_date  date not null references public.reunions(meeting_date) on delete cascade,
  position      integer not null default 0,
  time_from     time,
  time_to       time,
  charge        text,
  chef_name     text
);
create index if not exists timetable_rows_date_idx on public.timetable_rows (meeting_date, position);

-- 4. Chef attendance (Reunion or Preparation day)
create table if not exists public.chef_attendance (
  id          uuid primary key default gen_random_uuid(),
  chef_id     uuid not null references public.chefs(id) on delete cascade,
  kind        text not null check (kind in ('reunion','preparation')),
  event_date  date not null,
  status      text not null check (status in ('present','late','excused','absent')),
  unique (chef_id, kind, event_date)
);

-- 5. Security: leaders only, nobody else can even read ---------------------
alter table public.chefs           enable row level security;
alter table public.reunions        enable row level security;
alter table public.timetable_rows  enable row level security;
alter table public.chef_attendance enable row level security;

do $$
declare t text;
begin
  foreach t in array array['chefs','reunions','timetable_rows','chef_attendance'] loop
    execute format('drop policy if exists "%1$s_leaders" on public.%1$s', t);
    execute format('create policy "%1$s_leaders" on public.%1$s for all to authenticated using (public.is_leader()) with check (public.is_leader())', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

-- 6. Chef profile counts (leaders only, via security_invoker) --------------
-- "attended" = present + late (late chefs are counted inside attended).
create or replace view public.chef_attendance_summary
with (security_invoker = true) as
select c.id as chef_id,
       a.kind,
       count(*) filter (where a.status in ('present','late')) as attended,
       count(*) filter (where a.status = 'late')              as late,
       count(*) filter (where a.status = 'excused')           as excused,
       count(*) filter (where a.status = 'absent')            as absent
from public.chefs c
left join public.chef_attendance a on a.chef_id = c.id
group by c.id, a.kind;

revoke all on public.chef_attendance_summary from anon, authenticated;
grant select on public.chef_attendance_summary to authenticated;

-- 7. Chef photos: equipiers must not be able to read the chefs/ folder -----
drop policy if exists "photos_read" on storage.objects;
create policy "photos_read" on storage.objects
  for select to authenticated
  using (bucket_id = 'photos' and (name not like 'chefs/%' or public.is_leader()));
