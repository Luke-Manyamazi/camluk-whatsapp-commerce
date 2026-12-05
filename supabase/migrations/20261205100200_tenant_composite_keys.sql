-- Tenant integrity: add unique (business_id, id) to tenant-owned parent tables so that
-- child tables can use composite foreign keys (business_id, parent_id). A composite FK
-- makes it impossible, at the database level, for a row in one business to reference
-- a row that belongs to another business.
--
-- id is already the primary key, so these constraints can never fail on existing data.

do $$
declare
  t text;
begin
  foreach t in array array[
    'services', 'customers', 'conversations', 'leads', 'whatsapp_channels', 'automation_rules'
  ]
  loop
    if not exists (
      select 1 from pg_constraint
      where conname = t || '_business_id_id_key'
        and conrelid = ('public.' || t)::regclass
    ) then
      execute format(
        'alter table public.%I add constraint %I unique (business_id, id)',
        t, t || '_business_id_id_key'
      );
    end if;
  end loop;
end;
$$;
