-- Reproduces the production schema as inspected on 2026-12-05, on top of the
-- migrations recorded in production's history (up to 20260914170000).
-- Everything below was applied to production by hand, outside the migration history.

-- businesses.status (from the old apps/api migrations)
alter table public.businesses add column status text not null default 'active';

-- Hand-created whatsapp_channels, with a different shape from the repository migration
create table public.whatsapp_channels (
    id uuid primary key default gen_random_uuid(),
    business_id uuid not null references public.businesses(id) on delete cascade,
    name text not null,
    phone_number_id text,
    access_token_encrypted text,
    status text not null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

alter table public.conversations add column whatsapp_channel_id uuid;
alter table public.conversations add column inbox_read_at timestamptz;
alter table public.customers add column notes text;

create table public.platform_admins (
    user_id uuid primary key references auth.users(id) on delete cascade,
    role text not null default 'super_admin',
    created_at timestamptz not null default now()
);

-- Production already has RLS on every Camluk table (no policies) but keeps the
-- default browser-role grants.
alter table public.businesses enable row level security;
alter table public.services enable row level security;
alter table public.customers enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.leads enable row level security;
alter table public.whatsapp_channels enable row level security;
alter table public.platform_admins enable row level security;

-- Another application's table in the shared project: RLS off, readable by anon.
create table public.auth_users (
    id integer primary key,
    email text not null,
    password_hash text not null
);
grant select on public.auth_users to anon, authenticated;

-- Representative data that must survive the migrations untouched.
insert into public.businesses (id, name, slug) values
  ('11111111-1111-4111-8111-111111111111', 'Camluk Technologies', 'camluk');
insert into public.customers (id, business_id, phone, notes) values
  ('22222222-2222-4222-8222-222222222222', '11111111-1111-4111-8111-111111111111', '263770000001', null);
insert into public.conversations (id, business_id, customer_id) values
  ('33333333-3333-4333-8333-333333333333', '11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222');
insert into public.messages (conversation_id, direction, content, external_message_id) values
  ('33333333-3333-4333-8333-333333333333', 'inbound', 'Hello', 'wamid.test-1');
insert into public.whatsapp_channels (business_id, name, phone_number_id, access_token_encrypted, status) values
  ('11111111-1111-4111-8111-111111111111', 'Main line', '1234567890', null, 'active'),
  ('11111111-1111-4111-8111-111111111111', 'Old line', '1234567891', null, 'inactive');
insert into public.auth_users (id, email, password_hash) values (1, 'farmer@example.com', 'hash');
