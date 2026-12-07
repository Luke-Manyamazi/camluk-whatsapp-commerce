-- Objectives can be archived ("deleted" in the UI). Their tasks, task timelines and audit
-- events are append-only history, so an objective is hidden rather than removed: archived
-- objectives drop out of the list and out of duplicate checks, and their history stays.

alter table public.objectives
    add column if not exists archived_at timestamptz,
    add column if not exists archived_by uuid references auth.users(id) on delete set null;

create index if not exists idx_objectives_business_active
    on public.objectives(business_id, created_at desc)
    where archived_at is null;
