-- Phase 18: finish a game round, keep its results, start the next round from zero.
-- Nothing is deleted. Every award stays in the database. "Finishing a round" saves a snapshot
-- (points + rank of every equipier) and the app then shows points MINUS what was saved.
-- Undo = delete the newest round on the Rounds tab. Safe to run more than once.

create table if not exists public.game_rounds (
  id         integer generated always as identity primary key,
  name       text not null,
  closed_at  timestamptz not null default now()
);

create table if not exists public.game_round_results (
  round_id    integer not null references public.game_rounds(id) on delete cascade,
  equipier_id bigint  not null,
  name        text,
  grade       text,
  points      integer not null default 0,
  rank        integer not null default 0,
  primary key (round_id, equipier_id)
);

alter table public.game_rounds enable row level security;
alter table public.game_round_results enable row level security;

-- Everybody signed in may know which round it is; only leaders see the saved results.
drop policy if exists "game_rounds_read" on public.game_rounds;
create policy "game_rounds_read" on public.game_rounds for select to authenticated using (true);
drop policy if exists "game_rounds_leaders" on public.game_rounds;
create policy "game_rounds_leaders" on public.game_rounds
  for all to authenticated using (public.is_leader()) with check (public.is_leader());
drop policy if exists "game_round_results_leaders" on public.game_round_results;
create policy "game_round_results_leaders" on public.game_round_results
  for all to authenticated using (public.is_leader()) with check (public.is_leader());

revoke all on public.game_rounds, public.game_round_results from anon, authenticated;
grant select, insert, update, delete on public.game_rounds, public.game_round_results to authenticated;

-- Points already saved per equipier (what the app subtracts). Shows no names, only numbers.
create or replace view public.round_offsets with (security_invoker = false) as
  select equipier_id, sum(points)::integer as pts from public.game_round_results group by equipier_id;
revoke all on public.round_offsets from anon, authenticated;
grant select on public.round_offsets to authenticated;

-- Finish the running round: save everybody's points and rank. Leaders only. One transaction.
create or replace function public.close_round(p_name text default null)
returns integer language plpgsql security definer set search_path = public as $$
declare rid integer; n integer;
begin
  if not public.is_leader() then raise exception 'Leaders only'; end if;
  select count(*) + 1 into n from public.game_rounds;
  insert into public.game_rounds (name) values (coalesce(nullif(trim(p_name), ''), 'Round ' || n)) returning id into rid;
  insert into public.game_round_results (round_id, equipier_id, name, grade, points, rank)
  select rid, x.id, x.name, x.grade, x.pts, rank() over (order by x.pts desc)
  from (
    select l.id, l.name, l.grade, (l.total - coalesce(o.pts, 0))::integer as pts
    from public.leaderboard l
    left join (select equipier_id, sum(points)::integer as pts from public.game_round_results where round_id <> rid group by equipier_id) o
      on o.equipier_id = l.id
  ) x;
  return rid;
end $$;
revoke all on function public.close_round(text) from public, anon;
grant execute on function public.close_round(text) to authenticated;
