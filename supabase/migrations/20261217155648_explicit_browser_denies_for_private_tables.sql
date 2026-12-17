drop policy if exists bwm_support_rate_limits_service_role_all on private.bwm_support_rate_limits;
create policy bwm_support_rate_limits_service_role_all
  on private.bwm_support_rate_limits
  for all
  to service_role
  using (true)
  with check (true);

drop policy if exists bwm_subscriptions_deny_browser_access on public.bwm_subscriptions;
create policy bwm_subscriptions_deny_browser_access
  on public.bwm_subscriptions for all to anon, authenticated
  using (false) with check (false);

drop policy if exists bwm_transactions_deny_browser_access on public.bwm_transactions;
create policy bwm_transactions_deny_browser_access
  on public.bwm_transactions for all to anon, authenticated
  using (false) with check (false);

drop policy if exists lovespark_rate_limits_deny_browser_access on public.lovespark_rate_limits;
create policy lovespark_rate_limits_deny_browser_access
  on public.lovespark_rate_limits for all to anon, authenticated
  using (false) with check (false);

drop policy if exists lovespark_surprises_deny_browser_access on public.lovespark_surprises;
create policy lovespark_surprises_deny_browser_access
  on public.lovespark_surprises for all to anon, authenticated
  using (false) with check (false);

drop policy if exists nova_chat_usage_deny_browser_access on public.nova_chat_usage;
create policy nova_chat_usage_deny_browser_access
  on public.nova_chat_usage for all to anon, authenticated
  using (false) with check (false);

drop policy if exists social_media_assets_deny_browser_access on public.social_media_assets;
create policy social_media_assets_deny_browser_access
  on public.social_media_assets for all to anon, authenticated
  using (false) with check (false);

drop policy if exists social_media_publications_deny_browser_access on public.social_media_publications;
create policy social_media_publications_deny_browser_access
  on public.social_media_publications for all to anon, authenticated
  using (false) with check (false);

drop policy if exists social_media_publish_logs_deny_browser_access on public.social_media_publish_logs;
create policy social_media_publish_logs_deny_browser_access
  on public.social_media_publish_logs for all to anon, authenticated
  using (false) with check (false);
