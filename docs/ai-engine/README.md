# Camluk AI Business Engine — architecture and foundation

**Status:** Accepted 2026-12-05 (decisions D1–D9 approved with the recommended defaults). Implementation proceeds milestone by milestone, starting with M0.
**Branch:** `feature/ai-business-engine-foundation`
**First tenant:** Camluk Technologies

The engine evolves this repository (Express API, Next.js dashboard, Supabase, Render) into a controlled-autonomy, multi-tenant AI business engine. The first vertical slice is Camluk's own prospecting and sales pipeline.

| # | Document | Contents |
| --- | --- | --- |
| 1 | [Repository audit](01-repository-audit.md) | What exists, 12 findings (3 × P0), what to reuse |
| 2 | [Current architecture](02-current-architecture.md) | Diagrams of today's system |
| 3 | [Target architecture](03-target-architecture.md) | Modular monolith + worker, 10 engine modules, 8 specialist agents, objective flow |
| 4 | [Database design](04-database-design.md) | Engine and prospecting tables, tenant keys, RLS, migration plan |
| 5 | [Security & tenant isolation](05-security-and-tenant-isolation.md) | Threat model, isolation layers, policy engine, approvals, n8n security, crawling rules, test plan |
| 6 | [Implementation sequence](06-implementation-sequence.md) | Milestones M0–M6, **Milestone 1 acceptance criteria**, Phase 7 acceptance test |
| 7 | [Dependencies, risks & decisions](07-dependencies-risks-and-decisions.md) | Decisions D1–D9, risks, assumptions |
| 8 | [Business logic & tools](08-business-logic-and-tools.md) | Domain rules, ICP, scoring, packages, cadence, metrics, tool catalogue, external stack |
| — | [Architecture decision records](adr/) | ADR-0001 onward |
| — | [Engineering standards](../engineering-standards.md) | Repository-wide code, security, testing and delivery rules |

## Summary

- **Fix the baseline first (M0).** CI has been red on `main` since September. Nine tables have no RLS. Migrations are split across three folders, so the schema can't be rebuilt from the repo.
- **Modular monolith + one worker process.** No microservices. A Postgres-backed queue, so no new infrastructure for the queue.
- **Agents are configuration.** Eight specialist agent definitions run on one runtime, with per-agent tool grants.
- **One policy gate.** Every tool call is `allow`, `require_approval` or `deny`. External sends require an approved campaign, are bound to the approved content hash, and are checked against limits and suppression in the send path.
- **n8n executes, Postgres decides.** Signed triggers and callbacks, with idempotency, timeouts and retries tracked in `workflow_executions`.
- **Prospecting is separate from inbound `leads`.** A prospect is promoted into `customers` + `leads` only when they engage.
