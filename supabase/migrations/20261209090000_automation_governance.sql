-- Automation governance.
--   automation_rule_changes:     who changed which rule, when, and what it looked like before/after.
--   automation_change_requests:  changes a business asks Camluk to make to its automation.
-- Rules themselves are managed by Camluk staff; business owners may only edit reply wording.
-- Both tables are written and read through the API (service role) only, like every other table.

create table if not exists public.automation_rule_changes (
    id uuid primary key default gen_random_uuid(),
    business_id uuid not null references public.businesses(id) on delete cascade,
    -- No foreign key: the history must outlive a deleted rule.
    rule_id uuid,
    rule_name text not null,
    action text not null check (
        action in ('created', 'updated', 'deleted', 'enabled', 'disabled', 'reply_edited',
                   'template_applied')
    ),
    actor_user_id uuid,
    actor_email text,
    actor_kind text not null check (actor_kind in ('platform', 'business')),
    before jsonb,
    after jsonb,
    created_at timestamptz not null default now()
);

create index if not exists idx_automation_rule_changes_business
    on public.automation_rule_changes (business_id, created_at desc);
create index if not exists idx_automation_rule_changes_rule
    on public.automation_rule_changes (rule_id, created_at desc);

create table if not exists public.automation_change_requests (
    id uuid primary key default gen_random_uuid(),
    business_id uuid not null references public.businesses(id) on delete cascade,
    rule_id uuid,
    requested_by uuid,
    requester_email text,
    message text not null check (char_length(btrim(message)) between 1 and 2000),
    status text not null default 'open'
        check (status in ('open', 'in_progress', 'done', 'declined')),
    resolution_note text check (resolution_note is null or char_length(resolution_note) <= 2000),
    resolved_by uuid,
    resolved_at timestamptz,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create index if not exists idx_automation_change_requests_business
    on public.automation_change_requests (business_id, created_at desc);
create index if not exists idx_automation_change_requests_open
    on public.automation_change_requests (status, created_at)
    where status in ('open', 'in_progress');

drop trigger if exists automation_change_requests_set_updated_at on public.automation_change_requests;
create trigger automation_change_requests_set_updated_at
before update on public.automation_change_requests
for each row execute function public.camluk_set_updated_at();

alter table public.automation_rule_changes enable row level security;
alter table public.automation_change_requests enable row level security;

revoke all on table public.automation_rule_changes, public.automation_change_requests
from anon, authenticated;
