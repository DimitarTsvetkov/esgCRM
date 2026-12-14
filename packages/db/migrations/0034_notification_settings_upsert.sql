-- Saving the email setting is an upsert (INSERT ... ON CONFLICT DO UPDATE), which needs UPDATE on
-- every column it sets. Row-level security still keeps each person to their own row.
GRANT UPDATE (user_id, organization_id) ON public.notification_settings TO authenticated;
