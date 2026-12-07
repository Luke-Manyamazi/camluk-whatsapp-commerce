-- Controlled permanent deletion ("purge") of a business.
--
-- audit_events and agent_task_events are append-only, and audit_events blocks deleting a
-- business that has history. Those guards stay. The only way past them is
-- public.purge_business(), which:
--   * refuses unless the business is already archived;
--   * allows deletes of the append-only rows for that one business, for that one transaction;
--   * deletes the business (everything else cascades);
--   * records a platform-level audit event (business_id null) with what was removed.
-- It is callable by the API's database role only.

create or replace function public.engine_reject_mutation()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'DELETE'
     and old.business_id is not null
     and current_setting('camluk.purging_business', true) = old.business_id::text then
    return old;
  end if;
  raise exception '% is append-only', tg_table_name using errcode = '42501';
end;
$$;

revoke all on function public.engine_reject_mutation() from public, anon, authenticated;

create or replace function public.purge_business(p_business_id uuid, p_actor_id text)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  target public.businesses%rowtype;
  summary jsonb;
begin
  select * into target from public.businesses where id = p_business_id for update;
  if not found then
    raise exception 'Business not found' using errcode = 'P0002';
  end if;
  if target.status <> 'archived' then
    raise exception 'Only archived businesses can be permanently deleted' using errcode = '55000';
  end if;

  summary := jsonb_build_object(
    'name', target.name,
    'slug', target.slug,
    'customers', (select count(*) from public.customers where business_id = p_business_id),
    'leads', (select count(*) from public.leads where business_id = p_business_id),
    'conversations', (select count(*) from public.conversations where business_id = p_business_id),
    'members', (select count(*) from public.business_memberships where business_id = p_business_id)
  );

  perform set_config('camluk.purging_business', p_business_id::text, true);
  delete from public.audit_events where business_id = p_business_id;
  delete from public.businesses where id = p_business_id;
  perform set_config('camluk.purging_business', '', true);

  insert into public.audit_events (business_id, actor_type, actor_id, action, target_type, target_id, metadata)
  values (null, 'platform_admin', p_actor_id, 'platform.business_purged', 'business',
          p_business_id::text, summary);

  return summary;
end;
$$;

revoke all on function public.purge_business(uuid, text) from public, anon, authenticated;
