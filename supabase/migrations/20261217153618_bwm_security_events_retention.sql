select cron.schedule(
  'bwm-security-events-retention',
  '15 * * * *',
  $job$delete from public.bwm_security_events where created_at <= now() - interval '30 days';$job$
)
where not exists (
  select 1 from cron.job where jobname = 'bwm-security-events-retention'
);
