create or replace function public.bwm_allow_support_request(p_fingerprint text)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  current_count integer;
  request_time timestamptz := now();
begin
  if p_fingerprint is null or p_fingerprint !~ '^[a-f0-9]{64}$' then
    return false;
  end if;

  insert into private.bwm_support_rate_limits (
    source_fingerprint, window_started_at, request_count, updated_at
  )
  values (p_fingerprint, request_time, 1, request_time)
  on conflict (source_fingerprint) do update
    set window_started_at = case
          when private.bwm_support_rate_limits.window_started_at <= request_time - interval '1 hour'
          then request_time
          else private.bwm_support_rate_limits.window_started_at
        end,
        request_count = case
          when private.bwm_support_rate_limits.window_started_at <= request_time - interval '1 hour'
          then 1
          else private.bwm_support_rate_limits.request_count + 1
        end,
        updated_at = request_time
  returning request_count into current_count;

  return current_count <= 5;
end;
$function$;

select cron.unschedule(jobid)
from cron.job
where jobname in ('bwm-support-rate-limit-retention','bwm-support-requests-retention');

select cron.schedule(
  'bwm-support-rate-limit-retention',
  '*/15 * * * *',
  $job$delete from private.bwm_support_rate_limits where updated_at <= now() - interval '48 hours';$job$
);

select cron.schedule(
  'bwm-support-requests-retention',
  '*/15 * * * *',
  $job$delete from public.bwm_support_requests where created_at <= now() - interval '48 hours';$job$
);
