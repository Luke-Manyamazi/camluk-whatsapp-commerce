-- ONE-OFF: wipe every business and all test data, leaving a clean platform.
--
-- Keeps:   platform admins (and their logins), agent/tool/workflow definitions (system config),
--          the schema and every migration.
-- Removes: every business and everything in it (members, customers, leads, conversations,
--          messages, services, WhatsApp channels, automation, onboarding, AI engine
--          objectives/tasks/prospects/campaigns/outreach), all audit events, the crawl cache,
--          and every login that is not a platform admin.
--
-- Run in the Supabase SQL Editor. It runs in one transaction: if anything fails, nothing
-- changes. THIS CANNOT BE UNDONE.

begin;

do $$
begin
  if (select count(*) from public.platform_admins) = 0 then
    raise exception 'No platform admins found; refusing to delete all logins.';
  end if;
end $$;

-- The audit log and agent task history are append-only; lift that only inside this transaction.
alter table public.audit_events disable trigger audit_events_append_only;
alter table public.agent_task_events disable trigger agent_task_events_append_only;

delete from public.audit_events;
delete from public.businesses;          -- cascades to every business-owned table
delete from public.crawl_domains;

alter table public.audit_events enable trigger audit_events_append_only;
alter table public.agent_task_events enable trigger agent_task_events_append_only;

-- Test logins (business owners/members). Platform admins are kept.
delete from auth.users u
 where not exists (select 1 from public.platform_admins a where a.user_id = u.id);

commit;

-- Check: everything should be 0 except platform_admins and remaining_logins.
select
  (select count(*) from public.businesses)            as businesses,
  (select count(*) from public.customers)             as customers,
  (select count(*) from public.leads)                 as leads,
  (select count(*) from public.conversations)         as conversations,
  (select count(*) from public.audit_events)          as audit_events,
  (select count(*) from public.platform_admins)       as platform_admins,
  (select count(*) from auth.users)                   as remaining_logins;
