-- Milestone 2: enable the research tools whose handlers ship in this release, and
-- adjust grants so one Web Researcher task can fetch a prospect's site and record
-- what the evidence shows.

insert into public.tool_definitions (key, description, risk_class, enabled) values
  ('prospects.list', 'List this objective''s prospects with researched profiles.', 'read', true)
on conflict (key) do update set enabled = true, risk_class = excluded.risk_class;

update public.tool_definitions
   set enabled = true
 where key in (
   'discovery.search',
   'web.fetch',
   'prospects.create_candidate',
   'prospects.find_duplicates',
   'prospects.update_profile'
 );

insert into public.agent_default_tools (agent_definition_id, tool_key)
select a.id, t.tool_key
from public.agent_definitions a
join (values
  ('market_researcher', 'prospects.find_duplicates'),
  ('web_researcher', 'prospects.update_profile'),
  ('qualifier', 'prospects.list'),
  ('solution_matcher', 'prospects.list'),
  ('outreach_manager', 'prospects.list')
) as t(agent_key, tool_key) on t.agent_key = a.key
on conflict do nothing;
