-- Per-prospect research is best effort. One business whose website is slow, broken or too
-- large must not stop the whole objective: a failed or dead research task (a fan-out task,
-- i.e. one with a parent) now counts as finished for the steps that wait on it, and the
-- qualifier works with whatever research succeeded.
--
-- Also gives the Web Researcher a larger token budget: a few fetched pages already exceeded
-- 30,000 tokens (2026-12-07, "Token budget exceeded (30273 > 30000)").

create or replace function public.claim_agent_tasks(p_worker text, p_limit integer, p_lease_seconds integer)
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
             and not (d.parent_task_id is not null and d.status in ('failed', 'dead'))
        )
      order by q.run_after, q.created_at
      for update skip locked
      limit greatest(least(p_limit, 50), 1)
   )
  returning t.*;
$$;

revoke all on function public.claim_agent_tasks(text, integer, integer) from public, anon, authenticated;
grant execute on function public.claim_agent_tasks(text, integer, integer) to service_role;

update public.agent_definitions
   set max_tokens = 80000, max_steps = greatest(max_steps, 10), version = version + 1
 where key = 'web_researcher' and max_tokens < 80000;
