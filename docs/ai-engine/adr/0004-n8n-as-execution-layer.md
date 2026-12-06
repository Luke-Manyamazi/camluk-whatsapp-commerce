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

## Implementation notes (M3, 2026-12-07)

- Runs live in `workflow_executions` (pending → triggered → succeeded | failed | timed_out).
  The worker's periodic jobs dispatch due runs and sweep missed deadlines; a run is
  recorded before n8n is called, so a crash between the two loses nothing.
- n8n Cloud makes the Node `crypto` module available to Code nodes, but `$vars` only on
  Pro/Enterprise plans. The workflows therefore keep the two Camluk secrets in a
  "Camluk settings" node, which works on every plan; email provider keys stay in n8n's
  credential store.
- Sends are not retried after a timeout (the provider may have accepted the message);
  trigger failures are retried, and the execution id is passed to the provider as its
  idempotency key so a retry cannot send twice.
- The workflow JavaScript is executed in CI against the API's signer and callback schema.
