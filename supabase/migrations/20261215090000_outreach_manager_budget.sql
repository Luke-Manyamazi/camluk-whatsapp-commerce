-- The Outreach Manager ran out of its 30,000-token budget on a 7-business objective before it
-- could resubmit a refused proposal (2026-12-07).
update public.agent_definitions
   set max_tokens = 80000, max_steps = greatest(max_steps, 12), version = version + 1
 where key = 'outreach_manager' and max_tokens < 80000;
