# 1. Repository audit

Audited commit: `047658a` on `main` (2026-09-18), along with the 51 GitHub issues and PRs.
Audit date: 2026-12-05.

## 1.1 What exists today

| Area                       | Implementation                                                                                                                                                                                                            | Notes                                                                                                  |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Monorepo                   | npm workspaces: `apps/api`, `apps/web`, `packages/shared`                                                                                                                                                                 | Node ≥ 20                                                                                              |
| API                        | Express 5, TypeScript (ESM), `@supabase/supabase-js` with the **service-role** key                                                                                                                                        | About 1,600 lines in `apps/api/src`                                                                    |
| Web                        | Next.js 16.3.5, React 19, Tailwind 4, client components that call the API via `lib/api.ts`                                                                                                                                | The browser never queries Supabase tables directly; it only uses Supabase Auth                         |
| Database                   | Supabase Postgres 17                                                                                                                                                                                                      | Migrations live in three places (see F3)                                                               |
| Auth                       | Supabase JWT → `requireAuth` → membership lookup → `req.auth = {userId, businessId, role}`                                                                                                                                | Active business is chosen with the `X-Business-Id` header, and membership is verified on every request |
| Roles                      | Business: `owner`, `admin`, `member`. Platform: `super_admin`, `support_admin` (`platform_admins` table)                                                                                                                  | `support_admin` is not distinguished from `super_admin` anywhere                                       |
| Business lifecycle         | `businesses.status` ∈ active/suspended/archived; inactive businesses get 403                                                                                                                                              |                                                                                                        |
| Onboarding                 | `business_onboarding` plus `/api/platform/onboarding`                                                                                                                                                                     | Issue #46 is still open                                                                                |
| WhatsApp                   | Meta Cloud API adapter, a placeholder mode, multiple channels per business, tokens encrypted with AES-256-GCM, HMAC webhook signature checks, inbound deduplication by `external_message_id`, delivery-status transitions | Webhook is processed inline in the request                                                             |
| CRM                        | customers (tags, notes), conversations (status, read state), messages, leads (status, service category)                                                                                                                   | `leads` are inbound and always tied to a `customer_id`                                                 |
| Automation                 | Keyword rules (`any/all/exact/contains`), 6 action types, `automation_logs`                                                                                                                                               | Deterministic, no AI                                                                                   |
| AI                         | `business_settings.ai_fallback_enabled` and `ai_provider` are stored                                                                                                                                                      | **No AI code exists**                                                                                  |
| Workflow / queue / workers | —                                                                                                                                                                                                                         | None. Issue #12 (outbox/queue) is open                                                                 |
| n8n, email, prospecting    | —                                                                                                                                                                                                                         | None                                                                                                   |
| Tests                      | `node:test` + `tsx`; 15 pure unit tests (auth helpers, automation matcher, Meta signature, webhook parser)                                                                                                                | No route, database or tenant-isolation integration tests (issues #8 and #21 are open)                  |
| CI                         | GitHub Actions: install → build API → lint web → build web → API tests → `npm audit`                                                                                                                                      | **Red on `main`** (see F2)                                                                             |
| Hosting                    | Render (`render.yaml` defines the API only, free plan, Oregon); web is configured in the Render dashboard                                                                                                                 |                                                                                                        |

## 1.2 Findings

Severity: **P0** means fix before any new engine work. **P1** means fix during Milestone 0/1. **P2** means track.

### F1 — P0 — Row Level Security missing on nine tenant and platform tables

RLS is enabled only on `profiles`, `business_memberships`, `automation_rules`, `automation_logs` and `business_settings`. The migrations never enable it on:
`businesses`, `services`, `customers`, `conversations`, `messages`, `leads`, `whatsapp_channels`, `platform_admins`, `business_onboarding`.

The web bundle includes `NEXT_PUBLIC_SUPABASE_ANON_KEY`. On Supabase, a `public` table without RLS can be reached through PostgREST using that key. **If production matches the migrations**, anyone who has the anon key can read and write customer PII and messages, and read the encrypted WhatsApp credentials. The application never queries tables from the browser, so turning RLS on with no `anon`/`authenticated` policies does not break the dashboard.
_Action:_ check production straight away (Supabase → Table Editor → "RLS disabled" badge), then ship migration `M0-1` (see doc 06).

### F2 — P0 — CI has failed on every recent `main` run

- `Lint web` fails with 13 errors, mostly `react-hooks/set-state-in-effect` from the stricter `eslint-config-next` 16 rules. Because of this, the web build, API tests and audit steps are **skipped**.
- `Run API tests` would also fail: `lib/supabase.ts` throws at import when `SUPABASE_URL` is missing, and CI does not set it. With dummy values, all 15 tests pass.
- The result is that no change merged to `main` since mid-September has passed through a working quality gate.

### F3 — P0 — Migration drift: the schema cannot be rebuilt from the repo

| Location                            | Contents                                                                                                                    | Applied by `supabase db push/reset`? |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| `supabase/migrations/`              | 9 migrations (core tables, memberships, automation, settings, tags, message metadata, WhatsApp channels, notes, read state) | Yes                                  |
| `apps/api/src/database/migrations/` | `platform_admins`, `businesses.status`, `business_onboarding`, membership→`auth.users` FK                                   | **No**                               |
| `database/migrations/`              | `messages.delivery_status` and related columns                                                                              | **No**                               |
| `apps/api/src/database/schema.sql`  | An old copy of the initial schema                                                                                           | Stale                                |

A clean database built from `supabase/migrations` is missing `businesses.status`, which `requireAuth` reads on every request, as well as `messages.delivery_status` and `platform_admins`. That makes database-backed integration tests impossible and makes disaster recovery unreliable.

### F4 — P1 — Platform member-management router is never mounted

`routes/platform-members.ts` defines `POST/PATCH/DELETE /businesses/:id/members`, but `server.ts` never imports it, and the web app doesn't call it. It is dead code, and the team-management part of issue #33 is not actually reachable.

**Resolved (Dec 2026):** the router is mounted, every add, role change, invite resend and removal is written to `audit_events`, new people are invited by email, staff logins are refused as members, and the owner can't be changed or removed. The admin business page has the Add member form.

### F5 — P1 — No audit trail for privileged actions

Platform admins can create businesses and owners, change a business's status, and change another tenant's automation rules and WhatsApp credentials. None of this is recorded. The engine's `audit_events` table (doc 04) should cover these actions too.

### F6 — P1 — Gaps in role checks inside automation

- `POST /api/automation/execute` and `POST /api/automation/rules/:id/duplicate` do not require `requireManager`.
- `/execute` takes `conversationId` and `messageId` from the request body and writes them into `automation_logs` **without checking they belong to the caller's business**. Foreign-key checks alone let a member record references to another tenant's IDs. No data is read across tenants, but the logs can be polluted. The actions themselves do filter on `business_id`.

### F7 — P2 — Minor tenant-scoping hardening

- `processWhatsAppStatusUpdate` updates `messages` by `external_message_id` only, with no business or channel filter. The risk is low (signed webhook, globally unique IDs).
- `retryFailedMessage` reads a message by ID before it scopes by conversation. Nothing leaks, because the following update is constrained, but the read should be scoped first.

### F8 — P1 — Webhook durability (issue #12)

The webhook runs customer upsert, conversation, message, automation and the outbound send synchronously inside Meta's request. There is no stored inbound event and no retry or outbox. On the Render free plan the API also sleeps after inactivity, so Meta retries go into a cold start. The engine's durable task queue (doc 03) can host the outbox later.

### F9 — P2 — Process-local rate limiter

The in-memory buckets are fine for one instance. They stop working once there is a worker plus a web process, or more than one instance.

### F10 — P2 — Environment-specific values in source

`render.yaml` hard-codes the production Supabase URL, which is not a secret but ties the file to one environment. Migration `001_platform_admins.sql` bootstraps `admin@camluk.co.za`. `lib/api.ts` falls back to the production API URL.

### F11 — P2 — Lead categories are hard-coded

`leads.ts` and `automation-actions.ts` hard-code five service categories. The `services` table holds the real catalogue. Offer-matching (Phase 4) must use `services` as the source of truth, not these constants.

### F12 — Info — `requireAuth` makes a network call to Supabase Auth on every request

This is acceptable at current volume. Verifying the JWT locally (with the JWKS) becomes worthwhile once agents and the dashboard poll task status.

## 1.3 What the engine should reuse, not duplicate

| Existing                                                 | Reuse for                                                                                                                 |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `business_memberships` + `requireAuth` + `X-Business-Id` | All engine API routes. Tenant context comes **only** from `req.auth.businessId`                                           |
| `requireManager` / roles                                 | Approvers (owner/admin). Members can view and draft but not approve                                                       |
| `platform_admins`                                        | Managing global agent and workflow templates (super_admin only)                                                           |
| AES-256-GCM helper in `whatsapp-channels.ts`             | Extract into a shared `lib/crypto.ts` and use it for `integration_connections`                                            |
| `services` table                                         | Camluk's offerings for prospect-to-offer matching                                                                         |
| `automation_rules` / `automation_logs`                   | Keep them as the deterministic WhatsApp layer. Agents may later _propose_ rules through approvals. Don't merge the tables |
| `leads`                                                  | **Do not overload.** A qualified prospect that replies can be _promoted_ into `customers` + `leads`                       |
| Delivery-status pattern on `messages`                    | The same state-machine approach for `outreach_messages`                                                                   |

## 1.4 Open GitHub issues that relate to this work

| Issue                                        | Relationship                                                              |
| -------------------------------------------- | ------------------------------------------------------------------------- |
| #12 Outbox/queue, durable webhooks           | Covered by the engine's durable task layer. Close it or re-scope after M1 |
| #8 / #21 Tests, tenant and role regression   | Prerequisite. M0 adds the DB-backed test harness these need               |
| #7 Security hardening                        | F1, F5 and F6 add to it                                                   |
| #33 Platform admin (audit logging remaining) | Covered by `audit_events`                                                 |
| #14 AI roadmap                               | Superseded by this engine plan                                            |
| #11 Production deploy                        | Render plan changes (doc 07)                                              |
