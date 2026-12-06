-- Milestone 5: approved outreach (doc 08 §8.6, doc 05 §5.5 and §5.8).
-- Messages are created only from an approved campaign, re-checked against the approval
-- hash and suppression list at send time, and sent through n8n. Opt-outs, bounces and
-- replies feed back into suppression, campaign stages and the CRM.

-- Prospects who reply by email may have no phone number. A customer needs at least one
-- way to reach them; existing rows all have a phone, so the check holds.
alter table public.customers alter column phone drop not null;
alter table public.customers
    add constraint customers_phone_or_email check (phone is not null or email is not null);

-- ---------------------------------------------------------------------------
-- Per-business sending settings. Off by default; test mode on by default.
-- ---------------------------------------------------------------------------

create table public.business_outreach_settings (
    business_id uuid primary key references public.businesses(id) on delete cascade,
    enabled boolean not null default false,
    -- Test mode delivers every message to test_recipient instead of the prospect.
    test_mode boolean not null default true,
    test_recipient text check (test_recipient is null or test_recipient ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
    -- Sender identity printed in every email footer (required by the outreach rules).
    sender_name text not null default '' check (char_length(sender_name) <= 120),
    postal_address text not null default '' check (char_length(postal_address) <= 300),
    timezone text not null default 'Africa/Harare',
    window_start_hour integer not null default 8 check (window_start_hour between 0 and 23),
    window_end_hour integer not null default 17 check (window_end_hour between 1 and 24),
    send_days integer[] not null default '{1,2,3,4,5}',
    updated_by uuid references auth.users(id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    check (window_end_hour > window_start_hour),
    check (send_days <@ array[0,1,2,3,4,5,6])
);

-- ---------------------------------------------------------------------------
-- Outreach messages: one row per email, bound to the approved content.
-- ---------------------------------------------------------------------------

create table public.outreach_messages (
    id uuid primary key default gen_random_uuid(),
    business_id uuid not null references public.businesses(id) on delete cascade,
    campaign_id uuid not null,
    campaign_prospect_id uuid not null,
    prospect_company_id uuid not null,
    contact_id uuid,
    pitch_draft_id uuid,
    step integer not null default 0 check (step between 0 and 2),
    to_email text not null check (to_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
    subject text not null check (char_length(subject) between 3 and 150),
    body text not null check (char_length(body) between 50 and 3000),
    -- sha256 of canonical {to, subject, body}: what the approval covered.
    content_hash text not null check (content_hash ~ '^[0-9a-f]{64}$'),
    status text not null default 'scheduled'
        check (status in ('scheduled', 'sending', 'sent', 'failed', 'unconfirmed', 'cancelled', 'bounced', 'complained')),
    status_reason text,
    scheduled_for timestamptz not null default now(),
    dispatched_at timestamptz,
    sent_at timestamptz,
    test_delivery boolean not null default false,
    workflow_execution_id uuid,
    provider_message_id text,
    -- Set when the message is dispatched; only the hash of the link token is stored.
    unsubscribe_token_hash text unique check (unsubscribe_token_hash is null or unsubscribe_token_hash ~ '^[0-9a-f]{64}$'),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (business_id, id),
    unique (campaign_prospect_id, step),
    foreign key (business_id, campaign_id)
        references public.prospect_campaigns(business_id, id) on delete cascade,
    foreign key (business_id, campaign_prospect_id)
        references public.campaign_prospects(business_id, id) on delete cascade,
    foreign key (business_id, prospect_company_id)
        references public.prospect_companies(business_id, id) on delete cascade,
    foreign key (business_id, contact_id)
        references public.prospect_contacts(business_id, id) on delete set null (contact_id),
    foreign key (business_id, pitch_draft_id)
        references public.pitch_drafts(business_id, id) on delete set null (pitch_draft_id),
    foreign key (business_id, workflow_execution_id)
        references public.workflow_executions(business_id, id) on delete set null (workflow_execution_id)
);

create index idx_outreach_messages_due on public.outreach_messages(scheduled_for) where status = 'scheduled';
create index idx_outreach_messages_campaign on public.outreach_messages(business_id, campaign_id, status);
create index idx_outreach_messages_dispatched on public.outreach_messages(business_id, campaign_id, dispatched_at);
create index idx_outreach_messages_recipient on public.outreach_messages(business_id, lower(to_email));
create index idx_outreach_messages_provider on public.outreach_messages(provider_message_id) where provider_message_id is not null;

-- ---------------------------------------------------------------------------
-- What came back: replies, bounces, complaints, opt-outs.
-- ---------------------------------------------------------------------------

create table public.outreach_events (
    id uuid primary key default gen_random_uuid(),
    business_id uuid not null references public.businesses(id) on delete cascade,
    message_id uuid,
    campaign_id uuid,
    prospect_company_id uuid,
    type text not null check (type in ('reply', 'bounce', 'complaint', 'unsubscribe', 'delivered')),
    from_email text,
    subject text check (subject is null or char_length(subject) <= 300),
    -- A bounded excerpt, never a full mailbox copy (doc 05 §5.8).
    body_excerpt text check (body_excerpt is null or char_length(body_excerpt) <= 2000),
    classification text
        check (classification is null or classification in
            ('interested', 'not_now', 'wrong_person', 'not_interested', 'unsubscribe', 'auto_reply', 'needs_review')),
    classified_by text check (classified_by is null or classified_by in ('rules', 'model', 'user')),
    handled boolean not null default false,
    external_ref text check (external_ref is null or char_length(external_ref) <= 300),
    received_at timestamptz not null default now(),
    created_at timestamptz not null default now(),
    unique (business_id, id),
    unique (business_id, external_ref),
    foreign key (business_id, message_id)
        references public.outreach_messages(business_id, id) on delete set null (message_id),
    foreign key (business_id, campaign_id)
        references public.prospect_campaigns(business_id, id) on delete set null (campaign_id),
    foreign key (business_id, prospect_company_id)
        references public.prospect_companies(business_id, id) on delete set null (prospect_company_id)
);

create index idx_outreach_events_business on public.outreach_events(business_id, received_at desc);


create trigger business_outreach_settings_set_updated_at before update on public.business_outreach_settings
for each row execute function public.camluk_set_updated_at();
create trigger outreach_messages_set_updated_at before update on public.outreach_messages
for each row execute function public.camluk_set_updated_at();

alter table public.business_outreach_settings enable row level security;
alter table public.outreach_messages          enable row level security;
alter table public.outreach_events            enable row level security;

revoke all on table
    public.business_outreach_settings,
    public.outreach_messages,
    public.outreach_events
from anon, authenticated;
