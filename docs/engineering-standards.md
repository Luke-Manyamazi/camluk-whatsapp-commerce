# Engineering standards

These standards apply to every change in this repository. Each item marked *(M0)* is enforced in CI from Milestone 0. The rest are adopted as each area is touched.

## Code
- Prettier formatting and ESLint, enforced in CI.
- Strict TypeScript; no new `any`.
- Validate every external input with Zod: request bodies, webhooks, n8n callbacks, model outputs.
- Shared schemas and types live in `packages/shared`. Database types are generated with `supabase gen types`.
- Layers: route (HTTP only) → service (business logic) → repository (data access).
- State changes go through explicit transition functions (see `docs/ai-engine/08-business-logic-and-tools.md`).

## Security
- RLS enabled on every table; no `anon`/`authenticated` grants on application tables *(M0, static check + DB test)*.
- Tenant context comes only from `req.auth.businessId` (API) or the claimed task row (worker).
- Tenant-owned tables have `unique (business_id, id)`, and children use composite foreign keys.
- Secrets live only in environment variables or encrypted columns, and are never logged, sent to the browser or put in prompts.
- Every privileged or agent action is written to `audit_events`.
- MFA for owners and platform admins; CSP on the web app; Dependabot, CodeQL and secret scanning on GitHub.

## Testing
- Unit tests for pure logic; database integration tests against Postgres for isolation, roles and constraints *(M0)*; Playwright for critical journeys.
- Every bug fix includes a regression test.
- Tests never need production secrets. The Supabase client is created lazily *(M0)*.

## Database
- Migrations live only in `supabase/migrations/`, are incremental and idempotent where they touch existing objects *(M0)*.
- A fresh database built from migrations must match what the code expects (CI applies all migrations from scratch) *(M0)*.
- Point-in-time recovery backups are enabled, and a restore is rehearsed.

## Delivery
- Branch → PR → CI green → review → merge. No direct pushes to `main` (branch protection).
- Environments: local → staging → production. Production deploys only what passed staging.
- PRs stay small and include acceptance criteria. Architectural decisions are recorded as ADRs.

## Observability
- Structured JSON logs with request ID and business ID; secrets redacted.
- Sentry on API, worker and web; uptime checks on `/health`; alerts for webhook failures, dead-letter tasks and spend spikes.
