-- Phase 6b: a private note per equipier, visible to leaders only.
-- It lives in equipier_private, which equipiers can never read.
alter table public.equipier_private add column if not exists notes text;
