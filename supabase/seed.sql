-- KARM Seed Reference
-- Personal accounts are isolated per auth.users row and provisioned automatically
-- by the on_auth_user_created trigger (public.handle_new_user).
-- Fixed reward milestones (7, 14, 21, 30, 45, 60, 75, 100) are enforced by
-- database check constraints and _reward_title_for_days().
--
-- Optional local development sanity query:
select table_name
from information_schema.tables
where table_schema = 'public'
order by table_name;
