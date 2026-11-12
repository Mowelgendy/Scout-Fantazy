-- Phase 9: clear ALL test data before going live.
-- Deletes every equipier and everything attached to them (points, attendance, private info).
-- KEEPS: rules, leaders, logins, settings.
-- Run ONCE, only when you are sure every equipier in the app is fake.

begin;
delete from awards;
delete from attendance_private;
delete from attendance;
delete from equipier_private;
delete from equipiers;
commit;

-- Check: every number below should be 0, and rules should still be listed.
select
  (select count(*) from equipiers)  as equipiers,
  (select count(*) from awards)     as awards,
  (select count(*) from attendance) as attendance,
  (select count(*) from rules)      as rules_kept;
