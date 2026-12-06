# 6. Implementation sequence and Milestone 1 acceptance criteria

Each milestone is one or more focused PRs into `feature/ai-business-engine-foundation`. That branch reaches `main` only after CI is green and the milestone's acceptance tests pass. Nothing is deployed to production untested.

## 6.1 Milestones

| # | Milestone | Scope | Exit gate |
| --- | --- | --- | --- |
| **M0** | **Baseline repair** (prerequisite) | Fix the 13 web lint errors; make API tests independent of env (lazy Supabase client); consolidate the three migration folders into `supabase/migrations`; migration that enables RLS on all tables and revokes anon/authenticated; composite `(business_id,id)` keys on existing tables; add a CI job that runs local Supabase + DB tests; static RLS check; fix F6 (manager role + ownership check on `/automation/execute`); mount or delete `platform-members.ts` (F4) | CI green on `main`. A fresh `supabase db reset` reproduces the schema the code expects. Anon-key test proves no table is readable |
| **M1** | **Engine core foundation** | Engine schema (core tables + claim RPC); tenant-scoped repository; agent registry + config resolver; tool registry + permissions; policy engine; approval service; audit + task events; Postgres queue + worker process (and an inline mode); model-provider interface with **Fake** + **Anthropic** adapters; orchestrator with a static plan template; `/api/engine/*` routes; dashboard pages *Objectives*, *Task timeline*, *Approvals* | §6.2 |
| M2 | Discovery, crawl, extract, evidence | Prospecting schema; `discovery.search` (source per D2); `web.fetch` with SSRF guard + robots + rate limits; extraction to a structured profile; evidence recording; deduplication | Objective produces deduplicated prospects with evidence links visible in the dashboard. Crawl-policy tests pass |
| M3 | n8n integration | workflow_definitions/executions, integration_connections, signed trigger, signed callback, timeout/retry sweeper, one "echo" workflow plus one "send test email to self" workflow | n8n security tests (doc 05 §5.9) pass. A real round trip in staging |
| M4 | Qualify, match, pitch | Scoring with explained criteria, offer matching against `services`, pitch drafts citing evidence, agent_memory, campaign proposal → approval request | Proposed campaign with scored prospects and pitches appears in the Approvals inbox |
| M5 | Approved outreach | Send through n8n → email provider within approved hash, limits and suppression; opt-out link and endpoint; reply/bounce ingestion; follow-up scheduling; promoting a replied prospect into `customers` + `leads` | Governance tests pass. A test campaign to internal mailboxes runs end to end |
| | *Status (2026-12-07)* | Built: send path with approval/suppression/window/limit checks, test mode, opt-out link + one-click, reply/bounce/complaint ingestion, rule + model reply classification, promotion to customers + leads. **Follow-ups are not built yet**: they need their own approved content (a later PR) | |
| M6 | Reporting + first acceptance test | Campaign funnel views, Performance Analyst report, dashboard campaign page; run the Phase 7 objective on staging, then production with low limits | Phase 7 acceptance test (§6.3) |

M0 is deliberately separate: the engine's isolation guarantees depend on RLS, a reproducible schema and a working CI gate.

## 6.2 Milestone 1 acceptance criteria

M1 is **done** only when every item below is shown by an automated test in CI (unless marked *manual*) and the PR has been reviewed.

**Schema and isolation**
1. Migrations apply cleanly to an empty local Supabase, after the M0 migrations, with no manual steps.
2. Every new table has RLS enabled and no anon/authenticated grants (static check plus an anon-key test that returns permission denied).
3. Every tenant-owned engine table has `business_id`, `unique(business_id,id)` and composite FKs. A test inserting an `agent_task` for business A with a `parent_task_id` from business B fails at the database.
4. User A cannot list, read, decide or cancel business B's objectives, tasks, events or approvals (404). A `businessId` in the request body is ignored.
5. `agent_task_events` and `audit_events` reject UPDATE and DELETE.

**Registry, config, tools and policy**
6. The eight agent definitions and the tool catalogue are seeded. `GET /api/engine/agents` returns the effective configuration for the active business, with no secrets.
7. Owners and admins can change an agent's `enabled`, `instructions_addendum` and limits. Members get 403. Each change bumps `config_version` and writes an `audit_event`.
8. The runtime exposes only granted tools to an agent. A call to an ungranted tool is denied and logged.
9. Policy decision-table tests cover every row of doc 05 §5.4, including `sensitive → require_approval (owner)`.

**Durable execution**
10. Tasks are claimed with `FOR UPDATE SKIP LOCKED`. Two concurrent workers never run the same task (concurrency test).
11. A task whose worker dies (lease expiry) is re-queued and finishes. A task failing `max_attempts` times becomes `dead` with the error recorded.
12. Submitting the same `idempotency_key` twice creates one task.
13. The worker runs as a separate process (`npm run worker --workspace=@camluk/api`) and inline in tests.

**Orchestrator, approvals and audit (with the Fake model provider)**
14. `POST /api/engine/objectives` creates an objective and a plan of tasks. The worker runs them through the agent runtime. Status moves `planning → running → awaiting_approval`.
15. A final `campaign.propose` step creates an `approval_request` with a `payload_hash`. Approving it (owner or admin) moves the objective to `completed`; rejecting it moves it to `cancelled`. Both are audited with the user ID.
16. A changed payload after approval is refused at execution (hash mismatch test).
17. Every model call and tool call appears in the task timeline with token counts. Secrets and API keys never appear in event payloads (redaction test).

**Model provider**
18. The `ModelProvider` interface has Fake and Anthropic adapters. CI uses only Fake. *Manual:* one staging run with Anthropic completes the M1 demo objective.
19. Per-task step and token budgets are enforced (a looping fake model is stopped and the task failed with `budget_exceeded`).

**Dashboard**
20. *Manual + build check:* an "AI Engine" sidebar section with Objectives (submit + list), Objective detail (task tree + timeline) and Approvals (pending list, approve/reject with note). Approve/reject buttons are hidden for members, and the API enforces this regardless.

**Non-regression**
21. All existing tests pass. Existing WhatsApp, CRM, automation and platform routes are unchanged (route snapshot test). Web lint and build are green.
22. README and `docs/ai-engine/` are updated. Each architectural decision is recorded in `docs/ai-engine/adr/`.

**Out of scope for M1:** real web crawling, email sending, n8n, prospect tables. The M1 demo objective runs research-style agents against the Fake provider and fixture data, which proves the plumbing before anything touches the outside world.

## 6.3 Phase 7 acceptance test (target for M6)

Given Luke (owner of Camluk) submits:
> "Find businesses in Zimbabwe that may need Camluk's AI automation and business software services. Research their websites, qualify them, identify the best Camluk offering, prepare personalised pitches and show me the proposed campaign for approval."

Then, on staging, with production-equivalent configuration:
1. An objective and a task tree are created and visible live in the dashboard.
2. At least N (agreed, e.g. 20) candidate businesses are discovered, each with ≥ 1 evidence record (URL, fetched_at, excerpt) gathered within robots.txt rules.
3. Duplicates (same domain or similar name) are merged.
4. Each prospect has a score with per-criterion reasons and evidence links, and a matched Camluk service from `services`.
5. Each qualified prospect has a personalised pitch that cites at least one fact from its evidence, plus an opt-out footer.
6. A campaign proposal (audience, pitches, limits, schedule) waits in Approvals. **No email has been sent.**
7. After approval, emails are sent only to approved, non-suppressed recipients, within limits, through the authorised integration, and the sent content matches the approved hash.
8. A reply is recorded and creates a follow-up task. An opt-out suppresses the contact immediately.
9. The campaign report shows discovered → qualified → approved → sent → delivered → replied.
10. Every step is attributable in `audit_events`.
