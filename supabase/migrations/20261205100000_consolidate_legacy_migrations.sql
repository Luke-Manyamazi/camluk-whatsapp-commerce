-- Consolidates schema changes that previously lived outside supabase/migrations:
--   apps/api/src/database/migrations/001_platform_admins.sql
--   apps/api/src/database/migrations/002_platform_business_lifecycle.sql
--   apps/api/src/database/migrations/003_business_onboarding.sql
--   apps/api/src/database/migrations/004_business_memberships_auth_fk.sql
--   database/migrations/20260914180000_add_message_delivery_status.sql
--
-- Production may already contain these objects (they were applied by hand), so every
-- statement is idempotent. On a fresh database this migration creates them; on
-- production it is a no-op apart from re-asserting constraints.

-- 001: platform administrators (separate from business memberships)
create table if not exists public.platform_admins (
    user_id uuid primary key references auth.users(id) on delete cascade,
    role text not null default 'super_admin'
        check (role in ('super_admin', 'support_admin')),
    created_at timestamptz not null default now()
);

-- 002: business lifecycle status
alter table public.businesses
    add column if not exists status text not null default 'active';

alter table public.businesses
    drop constraint if exists businesses_status_check;

alter table public.businesses
    add constraint businesses_status_check
    check (status in ('active', 'suspended', 'archived'));

create index if not exists idx_businesses_status on public.businesses(status);

-- 003: onboarding progress per business
create table if not exists public.business_onboarding (
    business_id uuid primary key references public.businesses(id) on delete cascade,
    business_details_completed boolean not null default false,
    workspace_completed boolean not null default false,
    services_completed boolean not null default false,
    whatsapp_completed boolean not null default false,
    automation_completed boolean not null default false,
    verification_completed boolean not null default false,
    completed_at timestamptz,
    updated_at timestamptz not null default now()
);

create index if not exists idx_business_onboarding_completed
    on public.business_onboarding(completed_at);

create or replace function public.touch_business_onboarding_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_business_onboarding_updated_at on public.business_onboarding;
create trigger trg_business_onboarding_updated_at
before update on public.business_onboarding
for each row execute function public.touch_business_onboarding_updated_at();

insert into public.business_onboarding (business_id)
select id from public.businesses
on conflict (business_id) do nothing;

-- 004: memberships reference Supabase Auth users directly.
-- NOT VALID keeps legacy rows from blocking the migration; new rows are enforced.
alter table public.business_memberships
    drop constraint if exists business_memberships_user_id_fkey;

alter table public.business_memberships
    add constraint business_memberships_user_id_fkey
    foreign key (user_id)
    references auth.users(id)
    on delete cascade
    not valid;

-- database/migrations: outbound WhatsApp delivery tracking
alter table public.messages
    add column if not exists delivery_status text,
    add column if not exists delivery_error text,
    add column if not exists delivered_at timestamptz,
    add column if not exists read_at timestamptz,
    add column if not exists failed_at timestamptz;

alter table public.messages
    drop constraint if exists messages_delivery_status_check;

alter table public.messages
    add constraint messages_delivery_status_check
    check (delivery_status in ('pending', 'sent', 'delivered', 'read', 'failed'));

create index if not exists idx_messages_delivery_status
    on public.messages(delivery_status)
    where delivery_status is not null;

-- Platform administrators are bootstrapped per environment, not in migrations:
--   insert into public.platform_admins (user_id, role)
--   select id, 'super_admin' from auth.users where lower(email) = '<admin email>'
--   on conflict (user_id) do nothing;
