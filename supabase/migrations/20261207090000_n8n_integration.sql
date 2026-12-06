-- Milestone 3: n8n integration (doc 04 §4.3, doc 05 §5.6).
-- n8n is a stateless executor: every run is tracked here, triggered with an HMAC
-- signature and finished by a separately signed callback. The stored business_id is
-- authoritative; nothing a callback says can move a run to another business.

create table public.workflow_definitions (
    id uuid primary key default gen_random_uuid(),
    key text not null unique check (key ~ '^[a-z][a-z0-9_]{1,62}$'),
    name text not null,
    description text not null default '',
    -- Webhook path inside n8n (joined to N8N_WEBHOOK_BASE_URL). Never a URL with secrets.
    n8n_path text not null check (n8n_path ~ '^[a-z0-9][a-z0-9/_-]{1,120}$'),
    timeout_seconds integer not null default 120 check (timeout_seconds between 10 and 3600),
    max_attempts integer not null default 3 check (max_attempts between 1 and 10),
    -- Whether a run whose result is unknown (timed out) may be triggered again.
    -- Sends are not: the provider may already have accepted the message.
    retry_on_timeout boolean not null default false,
    enabled boolean not null default true,
    version integer not null default 1,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table public.workflow_executions (
    id uuid primary key default gen_random_uuid(),
    business_id uuid not null references public.businesses(id) on delete cascade,
    workflow_key text not null references public.workflow_definitions(key),
    task_id uuid,
    -- What the run acts on (e.g. an outreach message), for the completion hook.
    subject_type text check (subject_type is null or subject_type ~ '^[a-z_]{1,40}$'),
    subject_id uuid,
    status text not null default 'pending'
        check (status in ('pending', 'triggered', 'succeeded', 'failed', 'timed_out', 'cancelled')),
    attempt integer not null default 0 check (attempt >= 0),
    max_attempts integer not null check (max_attempts between 1 and 10),
    input jsonb not null default '{}'::jsonb,
    request_payload_hash text not null check (request_payload_hash ~ '^[0-9a-f]{64}$'),
    response jsonb,
    error text,
    n8n_execution_id text,
    next_attempt_at timestamptz not null default now(),
    triggered_at timestamptz,
    deadline_at timestamptz,
    callback_received_at timestamptz,
    finished_at timestamptz,
    created_by uuid references auth.users(id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (business_id, id),
    foreign key (business_id, task_id)
        references public.agent_tasks(business_id, id) on delete set null (task_id)
);

create index idx_workflow_executions_business on public.workflow_executions(business_id, created_at desc);
create index idx_workflow_executions_due on public.workflow_executions(next_attempt_at) where status = 'pending';
create index idx_workflow_executions_deadline on public.workflow_executions(deadline_at) where status = 'triggered';
create index idx_workflow_executions_subject on public.workflow_executions(business_id, subject_type, subject_id);

create trigger workflow_definitions_set_updated_at before update on public.workflow_definitions
for each row execute function public.camluk_set_updated_at();
create trigger workflow_executions_set_updated_at before update on public.workflow_executions
for each row execute function public.camluk_set_updated_at();

insert into public.workflow_definitions (key, name, description, n8n_path, timeout_seconds, max_attempts, retry_on_timeout) values
  ('echo', 'Echo', 'Round-trip check: n8n verifies the signature and calls back with the input.', 'camluk-echo', 60, 3, true),
  ('send_email', 'Send email', 'Sends one email through the email provider configured in n8n and reports the provider message id.', 'camluk-send-email', 120, 3, false)
on conflict (key) do nothing;

alter table public.workflow_definitions enable row level security;
alter table public.workflow_executions  enable row level security;

revoke all on table
    public.workflow_definitions,
    public.workflow_executions
from anon, authenticated;
