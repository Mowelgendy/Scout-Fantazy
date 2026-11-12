-- Phase 4: list of round dates for the "Round of the day" selector.
create view round_dates with (security_invoker = true) as
select distinct awarded_on from awards;

grant select on round_dates to authenticated;
