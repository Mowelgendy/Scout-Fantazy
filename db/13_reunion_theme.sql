-- Adds the "Sous Theme" (title of the reunion) to each reunion. Safe to run more than once.
alter table public.reunions add column if not exists theme text;
