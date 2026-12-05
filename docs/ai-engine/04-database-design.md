# 4. Database design proposal

All new tables are created through incremental migrations in **`supabase/migrations/`**, the only migration path after M0 (see F3).

## 4.1 Conventions

| Rule | Detail |
| --- | --- |
| Tenant key | Every tenant-owned table has `business_id uuid not null references businesses(id) on delete cascade` |
| **Composite tenant FKs** | Every tenant-owned parent has `unique (business_id, id)`. Children reference `(business_id, parent_id)`. This makes it **impossible at the database level** for a row in tenant A to point at a row in tenant B, even if application code has a bug. Existing tables (`customers`, `services`, `conversations`, `leads`) get the same unique constraint, added without changing any data, so engine tables can reference them safely |
| Global vs tenant | Global templates (`agent_definitions`, `workflow_definitions`, `tool_definitions`) have **no** `business_id` and are edited by platform `super_admin` only. Tenant rows reference a template plus a pinned `template_version` |
| RLS | `enable row level security` on **every** table. No `anon` policies. `revoke all … from anon, authenticated`. The API uses the service role, so policies are defence in depth against key misuse and against future direct browser access |
| Timestamps | `created_at`, `updated_at` with the existing `camluk_set_updated_at()` trigger |
| Enums | `text` + `check` constraints, matching the existing style (easier to evolve than PG enums) |
| Append-only | `agent_task_events`, `audit_events` and `outreach_events` reject `UPDATE`/`DELETE` through a trigger |
| Secrets | Never stored in plain text. `integration_connections.secret_encrypted` uses the same AES-256-GCM helper, with the key in an environment variable |
| PII | Prospect contact data is limited to business contact points (role or generic emails preferred). There is a `retention_until` column, and purge jobs run in the worker |

## 4.2 Entity overview

```mermaid
erDiagram
  agent_definitions ||--o{ business_agent_configs : "template for"
  agent_definitions ||--o{ agent_tool_permissions : "default grants"
  tool_definitions ||--o{ agent_tool_permissions : grants
  businesses ||--o{ business_agent_configs : configures
  businesses ||--o{ objectives : submits
  objectives ||--o{ agent_tasks : "root + children"
  agent_tasks ||--o{ agent_tasks : delegates
  agent_tasks ||--o{ agent_task_events : timeline
  agent_tasks ||--o{ approval_requests : raises
  businesses ||--o{ agent_memory : remembers
  workflow_definitions ||--o{ business_workflows : "template for"
  business_workflows ||--o{ workflow_executions : runs
  agent_tasks ||--o{ workflow_executions : triggers
  businesses ||--o{ integration_connections : owns
  businesses ||--o{ audit_events : records

  businesses ||--o{ prospect_campaigns : runs
  prospect_campaigns ||--o{ campaign_prospects : targets
  prospect_companies ||--o{ campaign_prospects : "in"
  prospect_companies ||--o{ prospect_contacts : has
  prospect_companies ||--o{ prospect_evidence : "backed by"
  prospect_companies ||--o{ prospect_scores : scored
  prospect_companies ||--o{ prospect_offer_matches : matched
  services ||--o{ prospect_offer_matches : offer
  campaign_prospects ||--o{ outreach_messages : sends
  outreach_messages ||--o{ outreach_events : tracks
  businesses ||--o{ suppression_entries : suppresses
```

## 4.3 Engine core tables (Phase 3)

### Global (no tenant)
| Table | Key columns |
| --- | --- |
| `agent_definitions` | `id`, `key` (unique, e.g. `market_researcher`), `name`, `description`, `system_prompt`, `default_model`, `max_steps`, `max_tokens`, `allowed_delegates text[]`, `version int`, `status` (draft/active/retired) |
| `tool_definitions` | `key` (pk, e.g. `web.fetch`), `risk_class` check in (`read`,`internal_write`,`external_read`,`external_write`,`sensitive`), `input_schema jsonb`, `output_schema jsonb`, `enabled` |
| `agent_default_tools` | `(agent_definition_id, tool_key)`: the template's default grants |
| `workflow_definitions` | `id`, `key`, `name`, `n8n_workflow_ref` (an identifier, not a URL with credentials), `input_schema`, `timeout_seconds`, `max_attempts`, `version` |

### Tenant-owned
| Table | Key columns and constraints |
| --- | --- |
| `business_agent_configs` | `business_id`, `agent_definition_id`, `template_version`, `enabled`, `instructions_addendum`, `model_override`, `limits jsonb` (daily tasks, token budget), `config_version int`. Unique `(business_id, agent_definition_id)` |
| `agent_tool_permissions` | `business_id`, `agent_definition_id`, `tool_key`, `mode` check in (`allow`,`require_approval`,`deny`), `constraints jsonb` (e.g. domain allowlist, max sends/day). A tenant can **narrow** but never widen the template's risk class: `external_write` and `sensitive` cannot be set to `allow` without a matching campaign approval |
| `objectives` | `business_id`, `created_by` (auth user), `text`, `status` (planning/running/awaiting_approval/completed/failed/cancelled), `plan jsonb`, `result_summary` |
| `agent_tasks` | `business_id`, `objective_id`, `parent_task_id` (composite FK), `agent_key`, `config_version`, `status` (queued/running/waiting/awaiting_approval/succeeded/failed/dead/cancelled), `input jsonb`, `output jsonb`, `idempotency_key` (unique per business), `attempts`, `max_attempts`, `run_after`, `lease_owner`, `lease_expires_at`, `depends_on uuid[]`, `cost_tokens`, `cost_usd_micros`, `error` |
| `agent_task_events` | Append-only. `business_id`, `task_id`, `seq`, `type` (status_change/model_call/tool_call/tool_result/delegation/policy_decision/error), `payload jsonb` (redacted), `created_at` |
| `agent_memory` | `business_id`, `agent_key` (nullable = shared), `scope` (business/campaign/prospect), `scope_id`, `key`, `value jsonb`, `source_task_id`, `expires_at`. Structured memory only for now (no vectors in M1) |
| `business_workflows` | `business_id`, `workflow_definition_id`, `enabled`, `config jsonb` (non-secret), `integration_connection_id` |
| `workflow_executions` | `business_id`, `business_workflow_id`, `task_id`, `idempotency_key` (unique), `status` (pending/triggered/running/succeeded/failed/timed_out), `n8n_execution_id`, `request_payload_hash`, `response jsonb`, `attempt`, `deadline_at`, `callback_received_at` |
| `integration_connections` | `business_id`, `provider` (email_smtp/gmail/resend/n8n/…), `label`, `status`, `secret_encrypted`, `metadata jsonb` (non-secret: sending domain, from address), `verified_at`. Secrets are never returned by the API |
| `approval_requests` | `business_id`, `task_id`, `action_type` (campaign_launch/outreach_batch/pricing_exception/config_change/…), `risk_class`, `summary`, `payload jsonb`, `payload_hash` (sha256), `status` (pending/approved/rejected/expired/superseded), `requested_by_agent`, `decided_by` (auth user), `decided_at`, `decision_note`, `expires_at` |
| `audit_events` | Append-only. `business_id` (nullable for platform-level events), `actor_type` (user/platform_admin/agent/system/n8n), `actor_id`, `action`, `target_type`, `target_id`, `task_id`, `approval_id`, `ip`, `metadata jsonb`, `created_at` |

### Queue claim function
```sql
create function public.claim_agent_tasks(p_worker text, p_limit int, p_lease_seconds int)
returns setof public.agent_tasks
language sql security definer set search_path = public as $$
  update public.agent_tasks t
     set status = 'running', lease_owner = p_worker,
         lease_expires_at = now() + make_interval(secs => p_lease_seconds),
         attempts = t.attempts + 1, updated_at = now()
   where t.id in (
     select id from public.agent_tasks
      where status = 'queued' and run_after <= now()
      order by run_after
      for update skip locked
      limit p_limit)
  returning t.*;
$$;
revoke all on function public.claim_agent_tasks from public, anon, authenticated;
```
Execute is granted only to `service_role`. A sweeper re-queues `running` tasks whose lease has expired, or marks them `dead` once `max_attempts` is reached.

## 4.4 Prospecting tables (Phase 4 — separate from inbound `leads`)

| Table | Key columns and constraints |
| --- | --- |
| `prospect_campaigns` | `business_id`, `objective_id`, `name`, `status` (draft/proposed/approved/active/paused/completed/cancelled), `audience_criteria jsonb`, `template_rules jsonb`, `daily_send_limit`, `total_send_limit`, `approved_approval_id`, `approved_payload_hash` |
| `prospect_companies` | `business_id`, `name`, `normalized_name`, `primary_domain`, `country` (default `ZW`), `city`, `industry`, `size_estimate`, `profile jsonb`, `status` (candidate/researched/qualified/disqualified/converted), `converted_customer_id` (composite FK → `customers`). **Unique `(business_id, primary_domain)`** where the domain is not null. Trigram index on `normalized_name` to find duplicate candidates |
| `prospect_contacts` | `business_id`, `prospect_company_id`, `name`, `role`, `email`, `email_type` (generic/role/personal), `phone`, `source_evidence_id`, `lawful_basis` (e.g. `legitimate_interest_b2b`), `retention_until` |
| `prospect_evidence` | `business_id`, `prospect_company_id`, `source_url`, `fetched_at`, `http_status`, `robots_allowed bool`, `content_hash`, `excerpt` (bounded length), `extracted_fields jsonb`, `task_id` |
| `crawl_policies` | `business_id`, `domain`, `robots_txt`, `robots_fetched_at`, `crawl_delay_ms`, `blocked bool`: a per-domain cache plus a manual blocklist |
| `prospect_scores` | `business_id`, `prospect_company_id`, `campaign_id`, `score int` (0–100), `criteria jsonb` (each factor, its weight and evidence IDs), `model`, `task_id`. History is kept; the latest one is current |
| `prospect_offer_matches` | `business_id`, `prospect_company_id`, `service_id` (composite FK → `services`), `fit_score`, `rationale`, `evidence_ids uuid[]` |
| `campaign_prospects` | `business_id`, `campaign_id`, `prospect_company_id`, `contact_id`, `stage` (proposed/approved/excluded/contacted/replied/meeting/won/lost/opted_out), unique `(campaign_id, prospect_company_id)` |
| `pitch_drafts` | `business_id`, `campaign_prospect_id`, `version`, `subject`, `body`, `evidence_ids uuid[]`, `status` (draft/approved/rejected/superseded), `content_hash` |
| `outreach_messages` | `business_id`, `campaign_prospect_id`, `pitch_draft_id`, `sequence_step` (0 = initial, 1+ = follow-up), `to_email`, `status` (scheduled/sending/sent/delivered/bounced/failed/cancelled), `scheduled_for`, `provider_message_id`, `idempotency_key` (unique), `approval_id`, `content_hash` (must equal the approved draft hash) |
| `outreach_events` | Append-only. `business_id`, `outreach_message_id`, `type` (sent/delivered/opened/replied/bounced/complained/unsubscribed), `payload`, `occurred_at` |
| `suppression_entries` | `business_id`, `type` (email/domain/company), `value_normalized`, `reason` (opt_out/bounce/complaint/manual/legal), `source`, `created_at`. Unique `(business_id, type, value_normalized)`. **Checked inside the send path, not only when the campaign is planned** |

Reporting (`Performance Analyst`) reads these through SQL views (`v_campaign_funnel`, `v_campaign_daily`), so no extra tables are needed.

## 4.5 Migration plan

| Migration | Contents | Milestone |
| --- | --- | --- |
| `…_m0_enable_rls_all_tables.sql` | Enable RLS and revoke anon/authenticated on every existing public table | M0 |
| `…_m0_consolidate_legacy_migrations.sql` | Move the contents of `apps/api/src/database/migrations/*` and `database/migrations/*` into one idempotent migration (`if not exists` / `drop constraint if exists`) | M0 |
| `…_m0_tenant_composite_keys.sql` | `unique (business_id, id)` on customers, services, conversations, leads | M0 |
| `…_m1_engine_core.sql` | agent_definitions, tool_definitions, agent_default_tools, business_agent_configs, agent_tool_permissions, objectives, agent_tasks, agent_task_events, approval_requests, audit_events, claim RPC, append-only triggers, RLS | M1 |
| `…_m1_engine_seed.sql` | Eight agent definitions and the tool catalogue (data, not test fixtures) | M1 |
| `…_m2_prospecting.sql` | Prospecting tables, crawl_policies, suppression_entries | M2 |
| `…_m3_workflows.sql` | workflow_definitions, business_workflows, workflow_executions, integration_connections | M3 |
| `…_m4_memory.sql` | agent_memory | M4 |
| `…_m5_outreach.sql` | outreach_messages, outreach_events, pitch_drafts, reporting views | M5 |

The legacy folders stay in place with a README pointing at `supabase/migrations/` until production is confirmed to match, and are then deleted.
