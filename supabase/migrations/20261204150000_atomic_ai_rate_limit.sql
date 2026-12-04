-- Atomic reservation of an AI request slot.
--
-- Checking the limit and writing the log row in two separate requests lets parallel requests
-- slip through together. This function takes a per-user transaction-level advisory lock, checks
-- both limits and inserts the log row in ONE transaction, so concurrent calls for the same user
-- are serialised. Only the service role (the Edge Function) may call it.

create or replace function public.reserve_ai_request(
  p_user_id uuid,
  p_max_per_hour integer,
  p_min_seconds_between integer
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
  v_last timestamptz;
begin
  if p_user_id is null or p_max_per_hour < 1 or p_min_seconds_between < 0 then
    raise exception 'Invalid arguments' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('ai_request:' || p_user_id::text, 0));

  select count(*), max(created_at)
    into v_count, v_last
    from public.ai_request_log
   where user_id = p_user_id
     and created_at > now() - interval '1 hour';

  if v_count >= p_max_per_hour then
    return 'hourly_limit';
  end if;
  if v_last is not null and v_last > now() - make_interval(secs => p_min_seconds_between) then
    return 'too_soon';
  end if;

  insert into public.ai_request_log (user_id) values (p_user_id);
  return 'ok';
end;
$$;

revoke all on function public.reserve_ai_request(uuid, integer, integer) from public, anon, authenticated;
grant execute on function public.reserve_ai_request(uuid, integer, integer) to service_role;
