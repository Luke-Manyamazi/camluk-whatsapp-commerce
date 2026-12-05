# ADR-0004: n8n as the execution and integration layer, not the source of truth

- **Status:** Accepted (2026-12-05)
- **Date:** 2026-12-05

## Context
n8n is the chosen workflow orchestrator. If business state lived inside n8n executions, it would be hard to audit, test or isolate per tenant.

## Decision
The engine owns all state (`workflow_executions`, tasks, approvals, outreach). n8n receives a signed, idempotent trigger with the minimum input it needs, performs the integration (for example sending an email), and reports back through a signed callback. The stored `business_id` on the execution row is authoritative; values in n8n payloads are never trusted for tenant context. Provider credentials stay in n8n's credential store.

## Consequences
- n8n workflows can be rebuilt or replaced without data loss.
- Every external action has a matching engine record for audit and reporting.
- Workflows must be written to be idempotent on `executionId`.
