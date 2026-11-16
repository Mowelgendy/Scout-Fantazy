-- Phase 11b: add the "Plan de motivation des chefs" circles to the Year plan.
-- Safe to run more than once. Only widens the list of allowed sections.
alter table public.year_plan_items drop constraint if exists year_plan_items_section_check;
alter table public.year_plan_items
  add constraint year_plan_items_section_check
  check (section in ('voir','reflechir','agir','evaluer','project','retention','motivation'));
