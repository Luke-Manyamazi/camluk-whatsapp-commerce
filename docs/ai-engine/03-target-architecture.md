# 3. Target architecture — Camluk AI Business Engine

## 3.1 Principles

1. **Modular monolith.** The engine lives in `apps/api/src/engine/*` as modules with explicit interfaces. One codebase produces two processes: the **API** (HTTP) and the **worker** (task execution). No microservices.
2. **Postgres is the source of truth.** Tasks, approvals, evidence, prospects, campaigns and audit records all live in Supabase. n8n and model providers are stateless executors whose results are written back.
3. **Agents are configuration, not services.** An agent is a row (`agent_definitions`) plus a tenant override (`business_agent_configs`), executed by a generic runtime with a restricted tool set.
4. **Policy before action.** Every tool call goes through one policy gate that returns `allow`, `require_approval` or `deny`. Agents cannot reach external side effects any other way.
5. **Tenant context is never inferred from agent output.** `business_id` comes from the authenticated request or the task row, never from model text or n8n payloads.
6. **Additive.** WhatsApp, CRM, automation and platform admin behave the same. Engine routes live under a new prefix (`/api/engine/*`).

## 3.2 System view

```mermaid
flowchart TB
  subgraph Web["apps/web (Next.js)"]
    UI_OBJ["Objectives & tasks"]
    UI_APP["Approvals inbox"]
    UI_PROS["Prospects & evidence"]
    UI_CAMP["Campaigns & reporting"]
    UI_OLD["Existing CRM / WhatsApp / Automation"]
  end

  subgraph APIProc["API process (Render web service)"]
    ROUTES["/api/engine/* routes<br/>requireAuth + requireManager"]
    CB["/api/integrations/n8n/callback<br/>HMAC verified"]
    EXISTING["Existing routes<br/>(unchanged)"]
  end

  subgraph Engine["apps/api/src/engine (shared library)"]
    ORCH["Orchestrator<br/>objective → plan → tasks"]
    REG["Agent registry<br/>+ config resolver"]
    RT["Agent runtime<br/>(model loop)"]
    MP["Model-provider abstraction<br/>Anthropic | OpenAI | Fake"]
    TOOLS["Tool registry<br/>+ permissions"]
    POL["Policy & governance<br/>allow / approve / deny"]
    APPR["Approval service"]
    TQ["Task queue<br/>(Postgres, leased)"]
    N8N["n8n client<br/>signed trigger"]
    AUD["Audit & task events"]
    PROS["Prospecting domain<br/>(crawl, extract, dedupe, score, match, pitch, outreach, suppression)"]
  end

  subgraph WorkerProc["Worker process (Render background worker)"]
    LOOP["poll → claim → execute → record"]
    SWEEP["lease expiry & timeout sweeper"]
  end

  subgraph External
    N8NSRV["n8n<br/>(execution & integrations)"]
    LLM["Model providers"]
    MAIL["Authorised email provider"]
    WEBSITES["Public websites<br/>(robots.txt respected)"]
  end

  DB[("Supabase Postgres<br/>RLS on every table")]

  Web -->|Bearer + X-Business-Id| ROUTES
  Web --> EXISTING
  ROUTES --> ORCH & APPR & AUD
  ORCH --> TQ
  LOOP --> TQ
  LOOP --> RT
  RT --> REG & MP & TOOLS
  TOOLS --> POL
  POL -->|require_approval| APPR
  TOOLS --> PROS
  TOOLS --> N8N
  N8N -->|signed trigger| N8NSRV
  N8NSRV -->|signed callback| CB
  CB --> TQ
  N8NSRV --> MAIL
  N8NSRV --> WEBSITES
  MP --> LLM
  Engine --> DB
  SWEEP --> TQ
```

## 3.3 Modules (Phase 2 mapping)

| # | Module | Location | Responsibility |
| --- | --- | --- | --- |
| 1 | Agent registry | `engine/agents/registry.ts` | Loads `agent_definitions` (global templates) and resolves the effective config for a business |
| 2 | Agent configuration & instructions | `engine/agents/config.ts` | Merges the template with `business_agent_configs` (instructions addendum, model, limits, enabled). Versioned, so every task records the config version it ran with |
| 3 | Runtime & model-provider abstraction | `engine/runtime/*`, `engine/models/*` | `ModelProvider` interface (`generate({system, messages, tools, schema})`). Adapters: `fake` (deterministic, used in tests and CI), `anthropic`, `openai`. Token and cost accounting per call. Structured output is validated against JSON schemas |
| 4 | Central orchestrator | `engine/orchestrator/*` | Turns an objective into a plan (a DAG of tasks), enqueues tasks, reacts to task completion, assembles results. The orchestrator agent can only create tasks; it has no external tools |
| 5 | Task management & delegation | `engine/tasks/*` | Task lifecycle, parent/child tasks, dependencies, delegation from one agent to another with an allowed-delegates list |
| 6 | Durable execution | `engine/queue/*`, `worker.ts` | Postgres-backed queue: `claim_agent_tasks()` RPC using `FOR UPDATE SKIP LOCKED`, lease plus heartbeat, retries with exponential backoff, idempotency keys, dead-letter state |
| 7 | Tool registry & permissions | `engine/tools/*` | Each tool declares a name, input and output schemas, a **risk class** (`read`, `internal_write`, `external_read`, `external_write`, `sensitive`) and a handler. The runtime only exposes tools granted in `agent_tool_permissions` |
| 8 | n8n integration | `engine/integrations/n8n/*` | Signed trigger, callback verification, execution tracking, timeouts and retries. Details in doc 05 §5.6 |
| 9 | Approval & governance | `engine/governance/*` | Policy evaluation, approval requests, payload-hash binding, expiry, and rules for who may approve what |
| 10 | Monitoring & audit | `engine/audit/*` | `agent_task_events` (fine-grained timeline) and `audit_events` (append-only, attributable). Dashboard timeline view |

### Why a Postgres queue rather than Redis, BullMQ or pg-boss
- No new infrastructure: Supabase is already in use (dev rule: avoid unnecessary infrastructure).
- The API uses `supabase-js` and has no direct `pg` connection. One `security definer` RPC for claiming keeps that pattern.
- Volume is small (tens to hundreds of tasks per objective).
- **Revisit** if throughput passes roughly 50 tasks/second or if more than one worker type is needed.

## 3.4 The eight specialist agents (proposal — please confirm)

The brief asks for eight specialists but does not name them. The proposal below covers the Phase 4 vertical slice. The **orchestrator** is part of the engine and is not counted among the eight.

| Agent | Responsibility | Tools (risk class) | Autonomy |
| --- | --- | --- | --- |
| 1. Market Researcher | Turns an objective into target segments and search queries; finds candidate businesses | `discovery.search` (external_read), `prospects.create_candidate` (internal_write) | Auto |
| 2. Web Researcher | Fetches permitted public pages for a candidate | `web.fetch` (external_read: robots.txt, rate limit, domain allowlist per campaign) | Auto |
| 3. Business Analyst (Extractor) | Extracts structured facts and records evidence (URL, excerpt, hash, fetched_at) | `evidence.record`, `prospects.update_profile` (internal_write) | Auto |
| 4. Qualifier | Deduplication check, qualification and scoring with reasons | `prospects.find_duplicates` (read), `prospects.score` (internal_write) | Auto |
| 5. Solution Matcher | Matches prospect needs to Camluk `services` | `services.list` (read), `prospects.match_offer` (internal_write) | Auto |
| 6. Copywriter | Personalised pitch drafts that cite evidence | `pitches.draft` (internal_write) | Auto (drafts only) |
| 7. Outreach Manager | Builds the campaign proposal, schedules approved sends, follow-ups, replies, suppression | `campaign.propose` (internal_write), `outreach.send` (**external_write → approval-gated**), `suppression.check` (read) | Controlled |
| 8. Performance Analyst | Campaign and pipeline reporting | `reports.campaign_metrics` (read), `reports.write` (internal_write) | Auto |

Each agent is a row in `agent_definitions` with a system prompt, an allowed tool list, a default model, a max steps/tokens budget and allowed delegates. Adding a ninth agent means data plus (if needed) one tool, not a new service.

## 3.5 Objective → campaign flow (acceptance-test path)

```mermaid
sequenceDiagram
  actor Luke
  participant UI as Dashboard
  participant API
  participant O as Orchestrator
  participant W as Worker
  participant A as Specialist agents
  participant P as Policy/Approvals
  participant N as n8n
  Luke->>UI: Submit objective
  UI->>API: POST /api/engine/objectives
  API->>O: create root task (business_id from auth)
  O->>W: enqueue plan (research → crawl → extract → qualify → match → pitch → propose)
  loop per task
    W->>A: run agent with permitted tools
    A->>P: tool call
    P-->>A: allow (internal / read)
    A-->>W: result + evidence
  end
  W->>P: campaign.propose → approval_request (payload hash)
  P-->>UI: Approvals inbox
  Luke->>UI: Approve campaign (owner/admin)
  UI->>API: POST /api/engine/approvals/:id/decision
  API->>W: enqueue outreach tasks (bound to approved hash)
  W->>P: outreach.send → allowed only within approved campaign, limits, suppression
  W->>N: signed trigger (send email)
  N-->>API: signed callback (sent / failed)
  N-->>API: inbound reply webhook → follow-up task
```

## 3.6 Deployment target

| Process | Render service | When |
| --- | --- | --- |
| API | existing web service (**move off the free plan**, which sleeps) | M1 |
| Worker | new background worker, same repo, `node dist/worker.js` | M1 |
| Web | existing web service | — |
| n8n | n8n Cloud **or** a self-hosted Render service with its own Postgres (decision needed) | M3 |

In local development and CI, the worker can run in-process (`ENGINE_INLINE_WORKER=true`) so tests need no second process.
