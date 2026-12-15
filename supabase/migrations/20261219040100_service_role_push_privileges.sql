-- The send-push Edge Function reads queued notifications and the device tokens of their recipients, then
-- records the outcome. On hosted Supabase projects `service_role` has no SELECT/INSERT/UPDATE on tables
-- created in `public` (the default privileges only give it truncate, references, trigger and maintain),
-- so every call failed with "permission denied for table notifications" and no push was ever delivered.
-- Local databases still grant service_role everything, which is why this never showed up in tests.
--
-- Grant exactly what send-push touches, column by column. Anything else stays closed to service_role.

grant select (id, user_id, category, title, body, link, priority, push_requested, push_sent_at, created_at)
  on public.notifications to service_role;
grant update (push_sent_at, push_error) on public.notifications to service_role;

grant select (id, user_id, platform, token, disabled_at) on public.device_tokens to service_role;
grant update (disabled_at) on public.device_tokens to service_role;
