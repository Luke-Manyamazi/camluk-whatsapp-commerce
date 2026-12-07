-- The Market Researcher searches several segments and saves each candidate, which needed
-- more than 40,000 tokens on a five-business objective (2026-12-07, 42,791). The runtime now
-- also stops tool use and asks for a report before a budget runs out.
update public.agent_definitions
   set max_tokens = 100000, max_steps = greatest(max_steps, 15), version = version + 1
 where key = 'market_researcher' and max_tokens < 100000;
