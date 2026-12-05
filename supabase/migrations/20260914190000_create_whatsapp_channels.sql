-- Per-business WhatsApp channels.
--
-- Drift note (2026-12-05): production already had a hand-created whatsapp_channels
-- table with a different shape (status text instead of active, no
-- whatsapp_business_account_id / verify_token_encrypted / graph_api_version) and this
-- migration was never recorded there. It is therefore written to converge both cases:
-- on a fresh database it creates the table as designed; on production it adds the
-- missing columns without touching existing rows. Columns that existing rows cannot
-- satisfy are added as nullable there; the application treats a channel with missing
-- credentials as not configured.

create table if not exists whatsapp_channels (
    id uuid primary key default gen_random_uuid(),
    business_id uuid not null references businesses(id) on delete cascade,
    name text not null,
    whatsapp_business_account_id text not null,
    phone_number_id text not null unique,
    access_token_encrypted text not null,
    verify_token_encrypted text not null,
    graph_api_version text not null default 'v23.0',
    active boolean not null default true,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (business_id, name)
);

-- Converge a pre-existing table to the designed shape.
alter table whatsapp_channels add column if not exists whatsapp_business_account_id text;
alter table whatsapp_channels add column if not exists verify_token_encrypted text;
alter table whatsapp_channels add column if not exists graph_api_version text not null default 'v23.0';

do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'whatsapp_channels' and column_name = 'active'
  ) then
    alter table whatsapp_channels add column active boolean not null default true;
    -- The hand-created table tracked state in a text "status" column.
    if exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'whatsapp_channels' and column_name = 'status'
    ) then
      execute 'update whatsapp_channels set active = (lower(status) = ''active'')';
    end if;
  end if;
end;
$$;

create index if not exists idx_whatsapp_channels_business on whatsapp_channels(business_id);
create index if not exists idx_whatsapp_channels_active on whatsapp_channels(phone_number_id) where active = true;

alter table conversations add column if not exists whatsapp_channel_id uuid references whatsapp_channels(id) on delete set null;
alter table messages add column if not exists whatsapp_channel_id uuid references whatsapp_channels(id) on delete set null;

create index if not exists idx_conversations_whatsapp_channel on conversations(whatsapp_channel_id) where whatsapp_channel_id is not null;
create index if not exists idx_messages_whatsapp_channel on messages(whatsapp_channel_id) where whatsapp_channel_id is not null;
