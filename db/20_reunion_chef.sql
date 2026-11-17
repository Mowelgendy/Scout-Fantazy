-- Phase 13b: the "Chef du Réunion" - the chef chosen for each reunion (different every time).
-- Safe to run more than once. If the chef is deleted later, the reunion simply has no chef chosen.
alter table public.reunions add column if not exists chef_id uuid references public.chefs(id) on delete set null;
