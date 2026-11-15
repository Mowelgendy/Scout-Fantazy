-- Chef du Legion: one pinned chef with a description instead of a note. Safe to run more than once.
alter table public.chefs add column if not exists is_legion boolean not null default false;
alter table public.chefs add column if not exists description text;
-- At most one chef can be the Chef du Legion.
create unique index if not exists chefs_one_legion on public.chefs (is_legion) where is_legion;
