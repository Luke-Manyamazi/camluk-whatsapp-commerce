-- Production's hand-created whatsapp_channels table has a legacy "status text not null"
-- column with no default. The application tracks state in "active" and never sets
-- status, so inserting a new channel would fail there. Relax it and mark it deprecated.
-- Fresh databases never have this column, so this is a no-op for them.

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'whatsapp_channels' and column_name = 'status'
  ) then
    alter table public.whatsapp_channels alter column status drop not null;
    alter table public.whatsapp_channels alter column status set default 'active';
    comment on column public.whatsapp_channels.status is
      'Deprecated: superseded by active. Kept only for compatibility; do not use.';
  end if;
end;
$$;
