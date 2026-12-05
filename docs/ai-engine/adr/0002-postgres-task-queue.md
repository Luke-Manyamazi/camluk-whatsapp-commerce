# ADR-0002: Postgres-backed durable task queue

- **Status:** Accepted (2026-12-05)
- **Date:** 2026-12-05

## Context
Agent tasks must survive crashes, be retried safely, and never run twice at the same time. Options considered: Redis + BullMQ, pg-boss (needs a direct `pg` connection), a hosted queue, or a table in the existing Supabase database.

## Decision
Use `agent_tasks` as the queue. A `security definer` RPC `claim_agent_tasks()` claims rows with `FOR UPDATE SKIP LOCKED` and sets a lease. Workers heartbeat the lease. A sweeper re-queues expired leases and dead-letters tasks that exceed `max_attempts`. Idempotency comes from `unique (business_id, idempotency_key)`.

## Consequences
- No new infrastructure, and the queue state can be queried with plain SQL from the dashboard.
- Throughput is limited by Postgres. That is fine for the expected volume; revisit at about 50 tasks/second.
- The same mechanism can later host the WhatsApp outbox (issue #12).
