create table if not exists private.bwm_support_rate_limits (
  source_fingerprint text primary key
    check (source_fingerprint ~ '^[a-f0-9]{64}$'),
  window_started_at timestamptz not null,
  request_count integer not null default 0
    check (request_count >= 0 and request_count <= 100000),
  updated_at timestamptz not null default now()
);

alter table private.bwm_support_rate_limits enable row level security;
revoke all on table private.bwm_support_rate_limits from public, anon, authenticated;
grant usage on schema private to service_role;
grant select, insert, update, delete on table private.bwm_support_rate_limits to service_role;

create or replace function public.bwm_allow_support_request(p_fingerprint text)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  current_count integer;
  current_hour timestamptz := date_trunc('hour', now());
begin
  if p_fingerprint is null or p_fingerprint !~ '^[a-f0-9]{64}$' then
    return false;
  end if;

  insert into private.bwm_support_rate_limits (
    source_fingerprint, window_started_at, request_count, updated_at
  )
  values (p_fingerprint, current_hour, 1, now())
  on conflict (source_fingerprint) do update
    set window_started_at = case
          when private.bwm_support_rate_limits.window_started_at < current_hour
          then current_hour
          else private.bwm_support_rate_limits.window_started_at
        end,
        request_count = case
          when private.bwm_support_rate_limits.window_started_at < current_hour
          then 1
          else private.bwm_support_rate_limits.request_count + 1
        end,
        updated_at = now()
  returning request_count into current_count;

  return current_count <= 5;
end;
$function$;

revoke all on function public.bwm_allow_support_request(text)
  from public, anon, authenticated;
grant execute on function public.bwm_allow_support_request(text)
  to service_role;

drop policy if exists bwm_support_public_submit on public.bwm_support_requests;
revoke insert on table public.bwm_support_requests from anon, authenticated;
grant insert on table public.bwm_support_requests to service_role;

select cron.schedule(
  'bwm-support-rate-limit-retention',
  '35 3 * * *',
  $job$delete from private.bwm_support_rate_limits where updated_at <= now() - interval '2 days';$job$
)
where not exists (
  select 1 from cron.job where jobname = 'bwm-support-rate-limit-retention'
);
