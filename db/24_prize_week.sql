-- Phase 17: "Prize week" switch.
-- While it is ON, equipiers do not see the podium (top 3) or any points.
-- Leaders turn it on and off from Give points. Leaders always see everything.
-- Safe to run more than once.
create table if not exists public.app_settings (
  id          integer primary key check (id = 1),
  hide_podium boolean not null default false,
  updated_at  timestamptz not null default now()
);
insert into public.app_settings (id) values (1) on conflict (id) do nothing;

alter table public.app_settings enable row level security;
drop policy if exists "settings_read" on public.app_settings;
create policy "settings_read" on public.app_settings for select to authenticated using (true);
drop policy if exists "settings_leaders_write" on public.app_settings;
create policy "settings_leaders_write" on public.app_settings
  for all to authenticated using (public.is_leader()) with check (public.is_leader());

revoke all on public.app_settings from anon, authenticated;
grant select, insert, update, delete on public.app_settings to authenticated;
