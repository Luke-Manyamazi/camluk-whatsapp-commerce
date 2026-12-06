# ADR-0005: The engine uses a direct Postgres connection

- **Status:** Accepted (2026-12-05)

## Context
The existing API reaches Supabase through `supabase-js` (PostgREST) with the service-role key. The engine needs things PostgREST cannot provide:
- multi-statement transactions (creating an objective with its task graph; deciding an approval and updating its objective)
- row locks (`SELECT … FOR UPDATE` on an approval so two people cannot decide it at once)
- the queue functions running alongside ordinary queries in one session

It also needs to be testable end to end against plain Postgres in CI.

## Decision
Code under `apps/api/src/engine/` uses `pg` with a pool built from `DATABASE_URL`, which is Supabase's pooled connection string for the API and worker services. Every engine query takes a `businessId` explicitly; tenant context is never taken from model output or request bodies. The existing CRM and WhatsApp code keeps using `supabase-js` unchanged.

## Consequences
- **New server-side secret:** `DATABASE_URL` on Render, for the API and the worker. Never in the browser or in git.
- The connection role bypasses RLS, as the service role does. Isolation therefore relies on explicit `business_id` filters, composite foreign keys and the tenant-isolation tests (doc 05 §5.2).
- SSL is on for non-local hosts. Set `DATABASE_SSL_CA` to Supabase's CA certificate to enable full certificate verification.
