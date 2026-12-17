-- Phase 19: each equipier profile shows the points given or taken and why (the rule name).
-- Only the running round is shown: points saved by "Finish round" are not repeated.
-- The view shows no private attendance notes (late minutes, excuse reasons stay leaders only).
-- Run script 25 first. Safe to run more than once.
create or replace view public.equipier_points_log with (security_invoker = false) as
  select a.id, a.equipier_id, a.awarded_on, a.points, coalesce(r.name, 'Points') as reason, a.created_at
  from public.awards a
  left join public.rules r on r.id = a.rule_id
  where a.created_at > coalesce((select max(closed_at) from public.game_rounds), '-infinity'::timestamptz);
revoke all on public.equipier_points_log from anon, authenticated;
grant select on public.equipier_points_log to authenticated;
