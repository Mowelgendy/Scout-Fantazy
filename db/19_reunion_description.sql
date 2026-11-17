-- Phase 13: a description for each reunion (shown on Home, in the reunion PDF, and to the sub-leader).
-- Safe to run more than once. The sub-leader's existing read rule on reunions already covers the new column.
alter table public.reunions add column if not exists description text;
