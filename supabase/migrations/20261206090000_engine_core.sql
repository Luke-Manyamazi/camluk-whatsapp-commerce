-- AI Business Engine — Milestone 1 core schema.
-- Design: docs/ai-engine/04-database-design.md and 05-security-and-tenant-isolation.md
--
-- Conventions
--   * Global templates (agent_definitions, tool_definitions, agent_default_tools) have no
--     business_id and are edited by platform super-admins only.
--   * Tenant-owned tables carry business_id, expose unique (business_id, id), and use
--     composite foreign keys so a row can never reference another tenant's row.
--   * agent_task_events and audit_events are append-only.
--   * Every table enables RLS and revokes browser roles; access is via the API's
--     service-role client only.

-- ---------------------------------------------------------------------------
-- Global templates
-- ---------------------------------------------------------------------------

create table public.agent_definitions (
    id uuid primary key default gen_random_uuid(),
    key text not null unique check (key ~ '^[a-z][a-z0-9_]{1,62}$'),
    name text not null,
    description text not null default '',
    system_prompt text not null,
    default_model text not null,
    max_steps integer not null default 8 check (max_steps between 1 and 50),
    max_tokens integer not null default 20000 check (max_tokens between 1000 and 1000000),
    allowed_delegates text[] not null default '{}',
    version integer not null default 1 check (version >= 1),
    status text not null default 'active' check (status in ('draft', 'active', 'retired')),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table public.tool_definitions (
    key text primary key check (key ~ '^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$'),
    description text not null,
    risk_class text not null
        check (risk_class in ('read', 'internal_write', 'external_read', 'external_write', 'sensitive')),
    input_schema jsonb not null default '{}'::jsonb,
    output_schema jsonb not null default '{}'::jsonb,
    -- A tool is enabled only once its handler is implemented and tested.
    enabled boolean not null default false,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table public.agent_default_tools (
    agent_definition_id uuid not null references public.agent_definitions(id) on delete cascade,
    tool_key text not null references public.tool_definitions(key) on delete cascade,
    primary key (agent_definition_id, tool_key)
);

-- ---------------------------------------------------------------------------
-- Tenant configuration
-- ---------------------------------------------------------------------------

create table public.business_agent_configs (
    id uuid primary key default gen_random_uuid(),
    business_id uuid not null references public.businesses(id) on delete cascade,
    agent_definition_id uuid not null references public.agent_definitions(id) on delete restrict,
    template_version integer not null check (template_version >= 1),
    enabled boolean not null default true,
    instructions_addendum text not null default '' check (char_length(instructions_addendum) <= 4000),
    model_override text,
    limits jsonb not null default '{}'::jsonb,
    config_version integer not null default 1 check (config_version >= 1),
    updated_by uuid references auth.users(id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (business_id, agent_definition_id),
    unique (business_id, id)
);

create table public.agent_tool_permissions (
    id uuid primary key default gen_random_uuid(),
    business_id uuid not null references public.businesses(id) on delete cascade,
    agent_definition_id uuid not null references public.agent_definitions(id) on delete cascade,
    tool_key text not null references public.tool_definitions(key) on delete cascade,
    mode text not null check (mode in ('allow', 'require_approval', 'deny')),
    constraints jsonb not null default '{}'::jsonb,
    updated_by uuid references auth.users(id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (business_id, agent_definition_id, tool_key),
    unique (business_id, id)
);

-- ---------------------------------------------------------------------------
-- Work: objectives and tasks
-- ---------------------------------------------------------------------------

create table public.objectives (
    id uuid primary key default gen_random_uuid(),
    business_id uuid not null references public.businesses(id) on delete cascade,
    created_by uuid references auth.users(id) on delete set null,
    text text not null check (char_length(text) between 1 and 4000),
    status text not null default 'planning'
        check (status in ('planning', 'running', 'awaiting_approval', 'completed', 'failed', 'cancelled')),
    plan jsonb not null default '[]'::jsonb,
    result_summary text,
    error text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    completed_at timestamptz,
    unique (business_id, id)
);

create index idx_objectives_business_created on public.objectives(business_id, created_at desc);

create table public.agent_tasks (
    id uuid primary key default gen_random_uuid(),
    business_id uuid not null references public.businesses(id) on delete cascade,
    objective_id uuid not null,
    parent_task_id uuid,
    agent_key text not null,
    config_version integer not null default 1,
    title text not null check (char_length(title) between 1 and 200),
    status text not null default 'queued'
        check (status in ('queued', 'running', 'waiting', 'awaiting_approval', 'succeeded', 'failed', 'dead', 'cancelled')),
    input jsonb not null default '{}'::jsonb,
    output jsonb,
    idempotency_key text not null check (char_length(idempotency_key) between 1 and 200),
    attempts integer not null default 0 check (attempts >= 0),
    max_attempts integer not null default 3 check (max_attempts between 1 and 20),
    run_after timestamptz not null default now(),
    depends_on uuid[] not null default '{}',
    lease_owner text,
    lease_expires_at timestamptz,
    cost_tokens integer not null default 0 check (cost_tokens >= 0),
    error text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    started_at timestamptz,
    finished_at timestamptz,
    unique (business_id, id),
    unique (business_id, idempotency_key),
    foreign key (business_id, objective_id)
        references public.objectives(business_id, id) on delete cascade,
    foreign key (business_id, parent_task_id)
        references public.agent_tasks(business_id, id) on delete cascade,
    check ((status = 'running') = (lease_owner is not null and lease_expires_at is not null))
);

create index idx_agent_tasks_ready on public.agent_tasks(run_after) where status = 'queued';
create index idx_agent_tasks_lease on public.agent_tasks(lease_expires_at) where status = 'running';
create index idx_agent_tasks_objective on public.agent_tasks(business_id, objective_id);
create index idx_agent_tasks_parent on public.agent_tasks(business_id, parent_task_id)
    where parent_task_id is not null;

create table public.agent_task_events (
    id bigint generated always as identity primary key,
    business_id uuid not null references public.businesses(id) on delete cascade,
    task_id uuid not null,
    type text not null check (type in (
        'status_change', 'model_call', 'tool_call', 'tool_result', 'delegation',
        'policy_decision', 'approval', 'error', 'note'
    )),
    payload jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now(),
    foreign key (business_id, task_id) references public.agent_tasks(business_id, id) on delete cascade
);

create index idx_agent_task_events_task on public.agent_task_events(business_id, task_id, id);

-- ---------------------------------------------------------------------------
-- Governance: approvals and audit
-- ---------------------------------------------------------------------------

create table public.approval_requests (
    id uuid primary key default gen_random_uuid(),
    business_id uuid not null references public.businesses(id) on delete cascade,
    objective_id uuid,
    task_id uuid,
    action_type text not null check (action_type ~ '^[a-z][a-z0-9_]*$'),
    risk_class text not null
        check (risk_class in ('read', 'internal_write', 'external_read', 'external_write', 'sensitive')),
    required_role text not null default 'admin' check (required_role in ('admin', 'owner')),
    summary text not null check (char_length(summary) between 1 and 2000),
    payload jsonb not null,
    payload_hash text not null check (payload_hash ~ '^[0-9a-f]{64}$'),
    status text not null default 'pending'
        check (status in ('pending', 'approved', 'rejected', 'expired', 'superseded')),
    requested_by_agent text,
    decided_by uuid references auth.users(id) on delete set null,
    decided_at timestamptz,
    decision_note text check (decision_note is null or char_length(decision_note) <= 2000),
    expires_at timestamptz not null default (now() + interval '7 days'),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (business_id, id),
    foreign key (business_id, objective_id)
        references public.objectives(business_id, id) on delete cascade,
    foreign key (business_id, task_id)
        references public.agent_tasks(business_id, id) on delete cascade,
    check ((status in ('approved', 'rejected')) = (decided_at is not null))
);

create index idx_approval_requests_pending on public.approval_requests(business_id, created_at desc)
    where status = 'pending';

create table public.audit_events (
    id bigint generated always as identity primary key,
    -- Null for platform-level events. Businesses are archived, not deleted, so audit
    -- rows deliberately block hard deletion of a business that has history.
    business_id uuid references public.businesses(id) on delete restrict,
    actor_type text not null check (actor_type in ('user', 'platform_admin', 'agent', 'system', 'n8n')),
    actor_id text,
    action text not null check (action ~ '^[a-z][a-z0-9_.]*$'),
    target_type text,
    target_id text,
    objective_id uuid,
    task_id uuid,
    approval_id uuid,
    ip text,
    metadata jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now()
);

create index idx_audit_events_business on public.audit_events(business_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Append-only enforcement
-- ---------------------------------------------------------------------------

create function public.engine_reject_mutation()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  raise exception '% is append-only', tg_table_name using errcode = '42501';
end;
$$;

create trigger agent_task_events_append_only
before update or delete on public.agent_task_events
for each row execute function public.engine_reject_mutation();

create trigger audit_events_append_only
before update or delete on public.audit_events
for each row execute function public.engine_reject_mutation();

-- ---------------------------------------------------------------------------
-- updated_at maintenance
-- ---------------------------------------------------------------------------

create trigger agent_definitions_set_updated_at before update on public.agent_definitions
for each row execute function public.camluk_set_updated_at();
create trigger tool_definitions_set_updated_at before update on public.tool_definitions
for each row execute function public.camluk_set_updated_at();
create trigger business_agent_configs_set_updated_at before update on public.business_agent_configs
for each row execute function public.camluk_set_updated_at();
create trigger agent_tool_permissions_set_updated_at before update on public.agent_tool_permissions
for each row execute function public.camluk_set_updated_at();
create trigger objectives_set_updated_at before update on public.objectives
for each row execute function public.camluk_set_updated_at();
create trigger agent_tasks_set_updated_at before update on public.agent_tasks
for each row execute function public.camluk_set_updated_at();
create trigger approval_requests_set_updated_at before update on public.approval_requests
for each row execute function public.camluk_set_updated_at();

-- ---------------------------------------------------------------------------
-- Durable queue (ADR-0002)
-- ---------------------------------------------------------------------------

-- Claims up to p_limit ready tasks for one worker. SKIP LOCKED guarantees that
-- concurrent workers never claim the same task. A task is ready when it is queued,
-- due, and every task it depends on has succeeded.
create function public.claim_agent_tasks(p_worker text, p_limit integer, p_lease_seconds integer)
returns setof public.agent_tasks
language sql
security definer
set search_path = public
as $$
  update public.agent_tasks t
     set status = 'running',
         lease_owner = p_worker,
         lease_expires_at = now() + make_interval(secs => greatest(p_lease_seconds, 5)),
         attempts = t.attempts + 1,
         started_at = coalesce(t.started_at, now())
   where t.id in (
     select q.id
       from public.agent_tasks q
      where q.status = 'queued'
        and q.run_after <= now()
        and not exists (
          select 1 from public.agent_tasks d
           where d.business_id = q.business_id
             and d.id = any (q.depends_on)
             and d.status <> 'succeeded'
        )
      order by q.run_after, q.created_at
      for update skip locked
      limit greatest(least(p_limit, 50), 1)
   )
  returning t.*;
$$;

-- Extends a lease the worker still holds. Returns false if the lease was lost.
create function public.heartbeat_agent_task(p_task_id uuid, p_worker text, p_lease_seconds integer)
returns boolean
language sql
security definer
set search_path = public
as $$
  with updated as (
    update public.agent_tasks
       set lease_expires_at = now() + make_interval(secs => greatest(p_lease_seconds, 5))
     where id = p_task_id and status = 'running' and lease_owner = p_worker
    returning 1
  )
  select exists (select 1 from updated);
$$;

-- Recovers tasks whose worker died: re-queues them with exponential backoff, or marks
-- them dead once max_attempts is reached. Returns the number of tasks recovered.
create function public.recover_expired_agent_tasks()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  recovered integer;
begin
  with expired as (
    select id, attempts, max_attempts
      from public.agent_tasks
     where status = 'running' and lease_expires_at < now()
     for update skip locked
  )
  update public.agent_tasks t
     set status = case when e.attempts >= e.max_attempts then 'dead' else 'queued' end,
         lease_owner = null,
         lease_expires_at = null,
         run_after = now() + make_interval(secs => least(power(2, e.attempts)::integer * 15, 3600)),
         error = coalesce(t.error, 'Worker lease expired'),
         finished_at = case when e.attempts >= e.max_attempts then now() else null end
    from expired e
   where t.id = e.id;
  get diagnostics recovered = row_count;
  return recovered;
end;
$$;

revoke all on function public.claim_agent_tasks(text, integer, integer) from public, anon, authenticated;
revoke all on function public.heartbeat_agent_task(uuid, text, integer) from public, anon, authenticated;
revoke all on function public.recover_expired_agent_tasks() from public, anon, authenticated;
revoke all on function public.engine_reject_mutation() from public, anon, authenticated;
grant execute on function public.claim_agent_tasks(text, integer, integer) to service_role;
grant execute on function public.heartbeat_agent_task(uuid, text, integer) to service_role;
grant execute on function public.recover_expired_agent_tasks() to service_role;

-- ---------------------------------------------------------------------------
-- Row level security and browser-role revokes (explicit per table)
-- ---------------------------------------------------------------------------

alter table public.agent_definitions        enable row level security;
alter table public.tool_definitions         enable row level security;
alter table public.agent_default_tools      enable row level security;
alter table public.business_agent_configs   enable row level security;
alter table public.agent_tool_permissions   enable row level security;
alter table public.objectives               enable row level security;
alter table public.agent_tasks              enable row level security;
alter table public.agent_task_events        enable row level security;
alter table public.approval_requests        enable row level security;
alter table public.audit_events             enable row level security;

revoke all on table
    public.agent_definitions,
    public.tool_definitions,
    public.agent_default_tools,
    public.business_agent_configs,
    public.agent_tool_permissions,
    public.objectives,
    public.agent_tasks,
    public.agent_task_events,
    public.approval_requests,
    public.audit_events
from anon, authenticated;
