-- Security: enable Row Level Security on every Camluk table and remove the Data API
-- grants held by the browser-facing roles.
--
-- Why: the dashboard ships the Supabase anon key to every browser. A public table
-- without RLS can be read and written through PostgREST with that key (audit finding F1).
--
-- Scope: ONLY the tables this application owns, listed explicitly. The production
-- Supabase project is shared with another application whose tables also live in the
-- public schema; this migration must never change their access. For the same reason it
-- does not alter schema-wide default privileges. Each new Camluk table enables RLS and
-- revokes browser grants in its own migration (enforced by the static migration test).
--
-- Impact on this app: none. The dashboard uses Supabase only for authentication; all
-- data access goes through the API's service-role client, which bypasses RLS.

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

revoke all on table
    public.businesses,
    public.services,
    public.customers,
    public.conversations,
    public.messages,
    public.leads,
    public.profiles,
    public.business_memberships,
    public.automation_rules,
    public.automation_logs,
    public.business_settings,
    public.whatsapp_channels,
    public.platform_admins,
    public.business_onboarding
from anon, authenticated;
