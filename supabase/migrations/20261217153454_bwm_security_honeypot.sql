create table if not exists public.bwm_security_events (
  id uuid primary key default gen_random_uuid(),
  event_type text not null check (event_type in ('decoy_endpoint_hit', 'decoy_key_used')),
  request_path text not null check (char_length(request_path) between 1 and 180),
  request_method text not null check (request_method in ('GET', 'POST')),
  source_fingerprint text not null check (source_fingerprint ~ '^[a-f0-9]{64}$'),
  user_agent text check (user_agent is null or char_length(user_agent) <= 200),
  referrer_host text check (referrer_host is null or char_length(referrer_host) <= 120),
  has_authorization_header boolean not null default false,
  has_apikey_header boolean not null default false,
  decoy_key_matched boolean not null default false,
  body_size integer not null default 0 check (body_size between 0 and 8192),
  created_at timestamptz not null default now()
);

alter table public.bwm_security_events enable row level security;

revoke all on table public.bwm_security_events from anon, authenticated;
grant select on table public.bwm_security_events to authenticated;
grant insert, select, delete on table public.bwm_security_events to service_role;

drop policy if exists bwm_security_events_owner_read on public.bwm_security_events;
create policy bwm_security_events_owner_read
  on public.bwm_security_events
  for select
  to authenticated
  using ((select private.is_bwm_owner()));

create index if not exists bwm_security_events_created_at_idx
  on public.bwm_security_events (created_at desc);
create index if not exists bwm_security_events_source_created_at_idx
  on public.bwm_security_events (source_fingerprint, created_at desc);

create or replace function public.bwm_record_security_event(
  p_event_type text,
  p_request_path text,
  p_request_method text,
  p_source_fingerprint text,
  p_user_agent text,
  p_referrer_host text,
  p_has_authorization_header boolean,
  p_has_apikey_header boolean,
  p_decoy_key_matched boolean,
  p_body_size integer
)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  recent_count integer;
begin
  if p_event_type not in ('decoy_endpoint_hit', 'decoy_key_used')
     or p_request_method not in ('GET', 'POST')
     or p_request_path is null
     or pg_catalog.char_length(p_request_path) < 1
     or pg_catalog.char_length(p_request_path) > 180
     or p_source_fingerprint is null
     or p_source_fingerprint !~ '^[a-f0-9]{64}$'
     or (p_user_agent is not null and pg_catalog.char_length(p_user_agent) > 200)
     or (p_referrer_host is not null and pg_catalog.char_length(p_referrer_host) > 120)
     or p_body_size is null
     or p_body_size < 0
     or p_body_size > 8192 then
    return false;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_source_fingerprint, 874219)
  );

  select pg_catalog.count(*)::integer
    into recent_count
    from public.bwm_security_events
   where source_fingerprint = p_source_fingerprint
     and created_at >= pg_catalog.now() - interval '1 minute';

  if recent_count >= 8 then
    return false;
  end if;

  insert into public.bwm_security_events (
    event_type, request_path, request_method, source_fingerprint,
    user_agent, referrer_host, has_authorization_header, has_apikey_header,
    decoy_key_matched, body_size
  ) values (
    p_event_type, p_request_path, p_request_method, p_source_fingerprint,
    p_user_agent, p_referrer_host, coalesce(p_has_authorization_header, false),
    coalesce(p_has_apikey_header, false), coalesce(p_decoy_key_matched, false),
    p_body_size
  );

  if pg_catalog.random() < 0.05 then
    delete from public.bwm_security_events
     where created_at < pg_catalog.now() - interval '30 days';
  end if;

  return true;
end;
$function$;

revoke all on function public.bwm_record_security_event(
  text, text, text, text, text, text, boolean, boolean, boolean, integer
) from public, anon, authenticated;
grant execute on function public.bwm_record_security_event(
  text, text, text, text, text, text, boolean, boolean, boolean, integer
) to service_role;

comment on table public.bwm_security_events is
  'Honeypot-only security telemetry. Stores pseudonymous source fingerprints and sanitized request metadata; never stores request bodies or credential values.';
