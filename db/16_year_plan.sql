-- Phase 11: Year plan (campagne d'année). LEADERS ONLY.
-- Safe to run more than once. Does not touch any existing table.

-- 1. The single plan of the year (always row id = 1)
create table if not exists public.year_plan (
  id          integer primary key default 1 check (id = 1),
  name        text,          -- campaign name
  description text,          -- campaign description
  habillage   text,          -- 1. Habillage description
  augmentation text,         -- 5. Plan d'augmentation description
  updated_at  timestamptz not null default now()
);
insert into public.year_plan (id) values (1) on conflict (id) do nothing;

-- 2. All circles of the plan. "section" says where a circle lives:
--    voir / reflechir / agir / evaluer  -> 2. Sous Theme (title + method + explication)
--    project                           -> 3. Projects during the year (title + explication)
--    retention                         -> 4. Plan de retention (title + explication)
create table if not exists public.year_plan_items (
  id          uuid primary key default gen_random_uuid(),
  section     text not null check (section in ('voir','reflechir','agir','evaluer','project','retention')),
  position    integer not null default 0,
  title       text,
  method      text,
  explication text,
  created_at  timestamptz not null default now()
);
create index if not exists year_plan_items_idx on public.year_plan_items (section, position);

-- 3. Security: leaders only, nobody else can even read
alter table public.year_plan       enable row level security;
alter table public.year_plan_items enable row level security;

do $$
declare t text;
begin
  foreach t in array array['year_plan','year_plan_items'] loop
    execute format('drop policy if exists "%1$s_leaders" on public.%1$s', t);
    execute format('create policy "%1$s_leaders" on public.%1$s for all to authenticated using (public.is_leader()) with check (public.is_leader())', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;
