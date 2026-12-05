-- Security: enable Row Level Security on every application table and remove the
-- Data API grants held by the browser-facing roles.
--
-- Why: the dashboard ships the Supabase anon key to every browser. A public table
-- without RLS can be read and written through PostgREST with that key. Nine tables
-- were in that state (audit finding F1).
--
-- Impact on the app: none. The web app uses Supabase only for authentication; all
-- data access goes through the API's service-role client, which bypasses RLS.
-- No policies are created for anon/authenticated, so those roles see nothing.

alter table public.businesses            enable row level security;
alter table public.services              enable row level security;
alter table public.customers             enable row level security;
alter table public.conversations         enable row level security;
alter table public.messages              enable row level security;
alter table public.leads                 enable row level security;
alter table public.profiles              enable row level security;
alter table public.business_memberships  enable row level security;
alter table public.automation_rules      enable row level security;
alter table public.automation_logs       enable row level security;
alter table public.business_settings     enable row level security;
alter table public.whatsapp_channels     enable row level security;
alter table public.platform_admins       enable row level security;
alter table public.business_onboarding   enable row level security;

-- Defence in depth: even with RLS on, browser roles hold no table privileges.
revoke all on all tables    in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;

-- Tables created by future migrations (owned by postgres) are not exposed by default.
alter default privileges for role postgres in schema public
    revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public
    revoke all on sequences from anon, authenticated;
