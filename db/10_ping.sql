-- Phase 9: tiny public function used by the daily keep-alive so Supabase's free plan
-- does not pause the project after a week without activity. It returns only the number 1.
create or replace function public.ping() returns integer
language sql stable security invoker as $$ select 1 $$;
grant execute on function public.ping() to anon, authenticated;
