-- AI Business Engine — Milestone 4: qualification, offer matching, pitch drafts and
-- campaign proposals (docs/ai-engine/04 §4.4, 08 §8.3–8.5).

-- ---------------------------------------------------------------------------
-- Per-business growth profile: ideal customer profile, scoring weights, threshold.
-- No row means the application default (Camluk's profile from doc 08) applies.
-- ---------------------------------------------------------------------------

create table public.business_growth_profiles (
    business_id uuid primary key references public.businesses(id) on delete cascade,
    icp jsonb not null,
    weights jsonb not null,
    qualify_threshold integer not null default 60 check (qualify_threshold between 1 and 100),
    updated_by uuid references auth.users(id) on delete set null,
    updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Explained scores (history kept; latest is current)
-- ---------------------------------------------------------------------------

create table public.prospect_scores (
    id uuid primary key default gen_random_uuid(),
    business_id uuid not null references public.businesses(id) on delete cascade,
    prospect_company_id uuid not null,
    objective_id uuid,
    score integer not null check (score between 0 and 100),
    components jsonb not null,
    criteria jsonb not null,
    weights jsonb not null,
    disqualified_reason text,
    task_id uuid,
    created_at timestamptz not null default now(),
    unique (business_id, id),
    foreign key (business_id, prospect_company_id)
        references public.prospect_companies(business_id, id) on delete cascade,
    foreign key (business_id, objective_id)
        references public.objectives(business_id, id) on delete set null (objective_id),
    foreign key (business_id, task_id)
        references public.agent_tasks(business_id, id) on delete set null (task_id)
);

create index idx_prospect_scores_latest
    on public.prospect_scores(business_id, prospect_company_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Best offering per prospect (must be one of the business's services)
-- ---------------------------------------------------------------------------

create table public.prospect_offer_matches (
    id uuid primary key default gen_random_uuid(),
    business_id uuid not null references public.businesses(id) on delete cascade,
    prospect_company_id uuid not null,
    objective_id uuid,
    service_id uuid not null,
    fit_score integer not null check (fit_score between 0 and 100),
    rationale text not null check (char_length(rationale) between 1 and 1500),
    evidence_ids uuid[] not null default '{}',
    task_id uuid,
    created_at timestamptz not null default now(),
    unique (business_id, id),
    foreign key (business_id, prospect_company_id)
        references public.prospect_companies(business_id, id) on delete cascade,
    foreign key (business_id, service_id)
        references public.services(business_id, id) on delete cascade,
    foreign key (business_id, objective_id)
        references public.objectives(business_id, id) on delete set null (objective_id),
    foreign key (business_id, task_id)
        references public.agent_tasks(business_id, id) on delete set null (task_id)
);

create index idx_prospect_offer_matches_latest
    on public.prospect_offer_matches(business_id, prospect_company_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Pitch drafts (versioned; content hash binds approval to exact text)
-- ---------------------------------------------------------------------------

create table public.pitch_drafts (
    id uuid primary key default gen_random_uuid(),
    business_id uuid not null references public.businesses(id) on delete cascade,
    prospect_company_id uuid not null,
    objective_id uuid,
    contact_id uuid,
    service_id uuid not null,
    version integer not null default 1 check (version >= 1),
    subject text not null check (char_length(subject) between 3 and 150),
    body text not null check (char_length(body) between 50 and 3000),
    evidence_ids uuid[] not null check (cardinality(evidence_ids) >= 1),
    content_hash text not null check (content_hash ~ '^[0-9a-f]{64}$'),
    status text not null default 'draft'
        check (status in ('draft', 'proposed', 'approved', 'rejected', 'superseded')),
    task_id uuid,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (business_id, id),
    foreign key (business_id, prospect_company_id)
        references public.prospect_companies(business_id, id) on delete cascade,
    foreign key (business_id, contact_id)
        references public.prospect_contacts(business_id, id) on delete set null (contact_id),
    foreign key (business_id, service_id)
        references public.services(business_id, id) on delete cascade,
    foreign key (business_id, objective_id)
        references public.objectives(business_id, id) on delete set null (objective_id),
    foreign key (business_id, task_id)
        references public.agent_tasks(business_id, id) on delete set null (task_id)
);

create index idx_pitch_drafts_prospect
    on public.pitch_drafts(business_id, prospect_company_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Campaigns and their audience
-- ---------------------------------------------------------------------------

create table public.prospect_campaigns (
    id uuid primary key default gen_random_uuid(),
    business_id uuid not null references public.businesses(id) on delete cascade,
    objective_id uuid,
    name text not null check (char_length(name) between 1 and 150),
    summary text not null check (char_length(summary) between 1 and 2000),
    status text not null default 'proposed'
        check (status in ('proposed', 'approved', 'active', 'paused', 'completed', 'cancelled')),
    channel text not null default 'email' check (channel in ('email')),
    daily_send_limit integer not null check (daily_send_limit between 1 and 200),
    total_send_limit integer not null check (total_send_limit between 1 and 5000),
    approval_id uuid,
    approved_payload_hash text check (approved_payload_hash is null or approved_payload_hash ~ '^[0-9a-f]{64}$'),
    created_by_task_id uuid,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (business_id, id),
    foreign key (business_id, objective_id)
        references public.objectives(business_id, id) on delete set null (objective_id),
    foreign key (business_id, approval_id)
        references public.approval_requests(business_id, id) on delete set null (approval_id),
    foreign key (business_id, created_by_task_id)
        references public.agent_tasks(business_id, id) on delete set null (created_by_task_id),
    check (total_send_limit >= daily_send_limit)
);

create table public.campaign_prospects (
    id uuid primary key default gen_random_uuid(),
    business_id uuid not null references public.businesses(id) on delete cascade,
    campaign_id uuid not null,
    prospect_company_id uuid not null,
    contact_id uuid,
    pitch_draft_id uuid,
    stage text not null default 'proposed'
        check (stage in ('proposed', 'approved', 'excluded', 'contacted', 'replied', 'meeting', 'won', 'lost', 'opted_out')),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (business_id, id),
    unique (campaign_id, prospect_company_id),
    foreign key (business_id, campaign_id)
        references public.prospect_campaigns(business_id, id) on delete cascade,
    foreign key (business_id, prospect_company_id)
        references public.prospect_companies(business_id, id) on delete cascade,
    foreign key (business_id, contact_id)
        references public.prospect_contacts(business_id, id) on delete set null (contact_id),
    foreign key (business_id, pitch_draft_id)
        references public.pitch_drafts(business_id, id) on delete set null (pitch_draft_id)
);

-- ---------------------------------------------------------------------------
-- Suppression: never contact these (checked when audiences are assembled and again
-- in the send path from Milestone 5)
-- ---------------------------------------------------------------------------

create table public.suppression_entries (
    business_id uuid not null references public.businesses(id) on delete cascade,
    type text not null check (type in ('email', 'domain')),
    value_normalized text not null check (value_normalized = lower(value_normalized)),
    reason text not null check (reason in ('opt_out', 'bounce', 'complaint', 'manual', 'legal')),
    source text,
    created_at timestamptz not null default now(),
    primary key (business_id, type, value_normalized)
);

-- ---------------------------------------------------------------------------
-- Agents that now work through every prospect of an objective need more steps.
-- ---------------------------------------------------------------------------

update public.agent_definitions
   set max_steps = 30, max_tokens = 150000, version = version + 1
 where key in ('qualifier', 'solution_matcher', 'copywriter') and max_steps < 30;

insert into public.tool_definitions (key, description, risk_class, enabled) values
  ('prospects.score', 'Rate a prospect against the ideal customer profile; the system calculates the score.', 'internal_write', true),
  ('prospects.match_offer', 'Record the best-matching business offering for a prospect.', 'internal_write', true),
  ('pitches.draft', 'Store a personalised pitch draft that cites evidence.', 'internal_write', true)
on conflict (key) do update set enabled = true, description = excluded.description;

insert into public.agent_default_tools (agent_definition_id, tool_key)
select a.id, t.tool_key
from public.agent_definitions a
join (values
  ('copywriter', 'prospects.list'),
  ('copywriter', 'services.list')
) as t(agent_key, tool_key) on t.agent_key = a.key
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Housekeeping
-- ---------------------------------------------------------------------------

create trigger pitch_drafts_set_updated_at before update on public.pitch_drafts
for each row execute function public.camluk_set_updated_at();
create trigger prospect_campaigns_set_updated_at before update on public.prospect_campaigns
for each row execute function public.camluk_set_updated_at();
create trigger campaign_prospects_set_updated_at before update on public.campaign_prospects
for each row execute function public.camluk_set_updated_at();

alter table public.business_growth_profiles  enable row level security;
alter table public.prospect_scores           enable row level security;
alter table public.prospect_offer_matches    enable row level security;
alter table public.pitch_drafts              enable row level security;
alter table public.prospect_campaigns        enable row level security;
alter table public.campaign_prospects        enable row level security;
alter table public.suppression_entries       enable row level security;

revoke all on table
    public.business_growth_profiles,
    public.prospect_scores,
    public.prospect_offer_matches,
    public.pitch_drafts,
    public.prospect_campaigns,
    public.campaign_prospects,
    public.suppression_entries
from anon, authenticated;
