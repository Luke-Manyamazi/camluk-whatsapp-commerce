-- AI Business Engine — Milestone 2: prospecting core.
-- Outbound prospects are deliberately separate from the inbound `leads` table
-- (docs/ai-engine/04 §4.4). A prospect is promoted into customers + leads only when it
-- engages.

-- ---------------------------------------------------------------------------
-- Prospect companies (deduplicated per business by domain and by source reference)
-- ---------------------------------------------------------------------------

create table public.prospect_companies (
    id uuid primary key default gen_random_uuid(),
    business_id uuid not null references public.businesses(id) on delete cascade,
    name text not null check (char_length(name) between 1 and 200),
    normalized_name text not null check (char_length(normalized_name) between 1 and 200),
    primary_domain text check (primary_domain ~ '^[a-z0-9-]+(\.[a-z0-9-]+)+$'),
    website_url text check (website_url is null or website_url ~ '^https?://'),
    country text not null default 'ZW' check (country ~ '^[A-Z]{2}$'),
    city text,
    address text,
    phone text,
    industry text,
    size_estimate text,
    profile jsonb not null default '{}'::jsonb,
    status text not null default 'candidate'
        check (status in ('candidate', 'researched', 'qualified', 'disqualified', 'converted')),
    source text not null check (source in ('google_places', 'manual', 'web', 'import')),
    source_ref text,
    converted_customer_id uuid,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (business_id, id),
    foreign key (business_id, converted_customer_id)
        references public.customers(business_id, id) on delete set null (converted_customer_id)
);

create unique index uq_prospect_companies_domain
    on public.prospect_companies(business_id, primary_domain) where primary_domain is not null;
create unique index uq_prospect_companies_source
    on public.prospect_companies(business_id, source, source_ref) where source_ref is not null;
create index idx_prospect_companies_name on public.prospect_companies(business_id, normalized_name);
create index idx_prospect_companies_status on public.prospect_companies(business_id, status);

-- Which objective found which prospect (a prospect can be relevant to several objectives).
create table public.objective_prospects (
    business_id uuid not null references public.businesses(id) on delete cascade,
    objective_id uuid not null,
    prospect_company_id uuid not null,
    added_by_task_id uuid,
    created_at timestamptz not null default now(),
    primary key (objective_id, prospect_company_id),
    foreign key (business_id, objective_id)
        references public.objectives(business_id, id) on delete cascade,
    foreign key (business_id, prospect_company_id)
        references public.prospect_companies(business_id, id) on delete cascade,
    foreign key (business_id, added_by_task_id)
        references public.agent_tasks(business_id, id) on delete set null (added_by_task_id)
);

create index idx_objective_prospects_prospect
    on public.objective_prospects(business_id, prospect_company_id);

-- ---------------------------------------------------------------------------
-- Evidence: every extracted fact is traceable to a fetched public source
-- ---------------------------------------------------------------------------

create table public.prospect_evidence (
    id uuid primary key default gen_random_uuid(),
    business_id uuid not null references public.businesses(id) on delete cascade,
    prospect_company_id uuid not null,
    source_url text not null check (source_url ~ '^https?://'),
    fetched_at timestamptz not null default now(),
    http_status integer,
    robots_allowed boolean not null,
    content_hash text check (content_hash is null or content_hash ~ '^[0-9a-f]{64}$'),
    -- A bounded excerpt, not a copy of the page.
    excerpt text check (excerpt is null or char_length(excerpt) <= 2000),
    extracted_fields jsonb not null default '{}'::jsonb,
    task_id uuid,
    created_at timestamptz not null default now(),
    unique (business_id, id),
    foreign key (business_id, prospect_company_id)
        references public.prospect_companies(business_id, id) on delete cascade,
    foreign key (business_id, task_id)
        references public.agent_tasks(business_id, id) on delete set null (task_id)
);

create index idx_prospect_evidence_company
    on public.prospect_evidence(business_id, prospect_company_id, fetched_at desc);

-- ---------------------------------------------------------------------------
-- Business contact points (role or generic addresses preferred; retention-limited)
-- ---------------------------------------------------------------------------

create table public.prospect_contacts (
    id uuid primary key default gen_random_uuid(),
    business_id uuid not null references public.businesses(id) on delete cascade,
    prospect_company_id uuid not null,
    name text,
    role text,
    email text check (email is null or email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
    email_type text check (email_type is null or email_type in ('generic', 'role', 'personal')),
    phone text,
    source_evidence_id uuid,
    lawful_basis text not null default 'legitimate_interest_b2b',
    retention_until timestamptz not null default (now() + interval '180 days'),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (business_id, id),
    foreign key (business_id, prospect_company_id)
        references public.prospect_companies(business_id, id) on delete cascade,
    foreign key (business_id, source_evidence_id)
        references public.prospect_evidence(business_id, id) on delete set null (source_evidence_id),
    check (email is not null or phone is not null)
);

create unique index uq_prospect_contacts_email
    on public.prospect_contacts(business_id, prospect_company_id, lower(email)) where email is not null;

-- ---------------------------------------------------------------------------
-- Crawling: global politeness state per domain, per-business blocklist
-- ---------------------------------------------------------------------------

-- Shared across tenants on purpose: robots.txt and rate limits are about the target
-- site, not about which business asked. Holds no tenant data.
create table public.crawl_domains (
    domain text primary key check (domain ~ '^[a-z0-9-]+(\.[a-z0-9-]+)+$'),
    robots_txt text check (robots_txt is null or char_length(robots_txt) <= 200000),
    robots_status integer,
    robots_fetched_at timestamptz,
    next_fetch_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table public.crawl_blocked_domains (
    business_id uuid not null references public.businesses(id) on delete cascade,
    domain text not null check (domain ~ '^[a-z0-9-]+(\.[a-z0-9-]+)+$'),
    reason text,
    created_by uuid references auth.users(id) on delete set null,
    created_at timestamptz not null default now(),
    primary key (business_id, domain)
);

-- Reserves the next request slot for a domain atomically, so concurrent workers keep
-- at least p_delay_ms between requests to one site. Returns how long to wait first.
create function public.reserve_crawl_slot(p_domain text, p_delay_ms integer)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  slot timestamptz;
begin
  insert into public.crawl_domains (domain) values (p_domain) on conflict (domain) do nothing;
  update public.crawl_domains
     set next_fetch_at = greatest(next_fetch_at, now()) + make_interval(secs => greatest(p_delay_ms, 0) / 1000.0),
         updated_at = now()
   where domain = p_domain
  returning next_fetch_at - make_interval(secs => greatest(p_delay_ms, 0) / 1000.0) into slot;
  return greatest(0, ceil(extract(epoch from (slot - now())) * 1000))::integer;
end;
$$;

revoke all on function public.reserve_crawl_slot(text, integer) from public, anon, authenticated;
grant execute on function public.reserve_crawl_slot(text, integer) to service_role;

-- ---------------------------------------------------------------------------
-- Housekeeping
-- ---------------------------------------------------------------------------

create trigger prospect_companies_set_updated_at before update on public.prospect_companies
for each row execute function public.camluk_set_updated_at();
create trigger prospect_contacts_set_updated_at before update on public.prospect_contacts
for each row execute function public.camluk_set_updated_at();

alter table public.prospect_companies     enable row level security;
alter table public.objective_prospects    enable row level security;
alter table public.prospect_evidence      enable row level security;
alter table public.prospect_contacts      enable row level security;
alter table public.crawl_domains          enable row level security;
alter table public.crawl_blocked_domains  enable row level security;

revoke all on table
    public.prospect_companies,
    public.objective_prospects,
    public.prospect_evidence,
    public.prospect_contacts,
    public.crawl_domains,
    public.crawl_blocked_domains
from anon, authenticated;
