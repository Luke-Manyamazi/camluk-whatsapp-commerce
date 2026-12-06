# EzGro BusinessOS

WhatsApp sales, CRM and an AI Business Engine for African businesses. **EzGro BusinessOS is a product of Camluk Technologies.**

The repository keeps its original name (`camluk-whatsapp-commerce`); code identifiers, storage keys and database objects still use the `camluk` prefix and should not be renamed.

> **In progress: the AI Business Engine.** This repository is evolving into a multi-tenant AI business engine with controlled autonomy. The architecture proposal, repository audit and milestone plan are in [`docs/ai-engine/`](docs/ai-engine/README.md). The existing WhatsApp and CRM functionality below is unchanged.

## What it does

- WhatsApp inbox for customer conversations
- Customer and lead management
- Rule-based automation
- Automatic lead creation and service classification
- Human handoff
- Business settings and service catalogue
- Meta WhatsApp Cloud API adapter with local placeholder mode
- Supabase authentication and business-level data isolation

## Architecture

```text
WhatsApp / Meta
      |
      v
Express API  --->  Supabase Postgres
      |                   |
      |                   +--> businesses
      |                   +--> customers
      |                   +--> conversations
      |                   +--> messages
      |                   +--> leads
      |                   +--> automation rules/logs
      |
      v
Next.js Dashboard
```

## Repository

```text
apps/web         Next.js dashboard
apps/api         Express + TypeScript API (tests in src/**/*.test.ts and test/)
packages/shared  shared types/utilities
supabase/        migrations (single source of truth), seed and local config
docs/            architecture, AI engine plan, security, engineering standards
```

## Local development

Requirements: Node.js 22 LTS (see `.node-version`) and npm.

```bash
npm ci
npm run dev
npm run dev:api
```

The dashboard runs on port 3000 and the API on port 4000.

### API environment

Copy `apps/api/.env.example` to `apps/api/.env` and provide:

- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `CORS_ORIGINS`
- WhatsApp/Meta values when onboarding is complete

### Web environment

The web app requires:

- `NEXT_PUBLIC_API_URL`
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`

## Authentication and tenant isolation

Dashboard API routes require a Supabase Bearer access token. The API resolves the authenticated user's business membership and scopes business resources to that business ID.

The service-role key is server-side only and must never be exposed to the browser.

## WhatsApp

Local development can run without Meta credentials. Placeholder mode records inbound/outbound activity in the application database without calling Meta.

Production requires:

- `WHATSAPP_BUSINESS_ID`
- `WHATSAPP_PHONE_NUMBER_ID`
- `WHATSAPP_VERIFY_TOKEN`
- `WHATSAPP_ACCESS_TOKEN`
- `WHATSAPP_APP_SECRET`
- `WHATSAPP_GRAPH_API_VERSION`

The webhook verifies `X-Hub-Signature-256` when `WHATSAPP_APP_SECRET` is configured.

For a real SaaS deployment, WhatsApp phone-number configuration should eventually be stored per business instead of relying on one process-wide business mapping.

## Database

All schema changes live in **`supabase/migrations/`**, the only migration source. Apply them in order (`supabase db push` or `supabase db reset` locally). `supabase/seed.sql` seeds the Camluk business and services for local development.

Every table has Row Level Security enabled, and the browser roles (`anon`, `authenticated`) have no table privileges. The dashboard uses Supabase only for sign-in; all data access goes through the API's service-role client.

Platform administrators are bootstrapped per environment (not in migrations):

```sql
insert into public.platform_admins (user_id, role)
select id, 'super_admin' from auth.users where lower(email) = '<admin email>'
on conflict (user_id) do nothing;
```

## AI Business Engine

The engine (`apps/api/src/engine`, design in `docs/ai-engine/`) adds objectives, specialist agents, a durable task queue, policy-gated tools and human approvals. It is available in the dashboard under **AI Engine** and **Approvals**.

Server-side configuration (API and worker only, never the browser):

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Supabase pooled Postgres connection string (required by the engine) |
| `ENGINE_MODEL_PROVIDER` | `demo` (default: deterministic, no key, no cost) or `anthropic` |
| `ANTHROPIC_API_KEY` | Required only with `ENGINE_MODEL_PROVIDER=anthropic` |
| `ENGINE_INLINE_WORKER` | `true` runs the worker inside the API process (staging); production uses a separate worker |
| `GOOGLE_PLACES_API_KEY` | Business discovery through Google Places Text Search (preferred when set) |
| `DISCOVERY_PROVIDER` | Optional: `google_places` or `claude_web_search`. Default: Places if its key is set, else Claude web search if `ANTHROPIC_API_KEY` is set |
| `DISCOVERY_MODEL` / `DISCOVERY_MAX_SEARCHES` | Claude web search model (default `claude-haiku-5-5`) and searches per discovery call (default 3, max 5; billed per search) |
| `ENGINE_MAX_PROSPECTS_PER_OBJECTIVE` | Cap on prospects researched per objective (default 10) |
| `N8N_WEBHOOK_BASE_URL` | n8n address for signed triggers, e.g. `https://camluk.app.n8n.cloud`. Setup: [n8n/README.md](n8n/README.md) |
| `N8N_SIGNING_SECRET` / `N8N_CALLBACK_SECRET` | Two **different** secrets (≥32 chars): one signs triggers to n8n, the other verifies callbacks from it |
| `PUBLIC_API_URL` | Public API address for n8n callbacks. Defaults to Render's `RENDER_EXTERNAL_URL` |
| `OUTREACH_FROM` | Sender for outreach and test emails, e.g. `Camluk Technologies <hello@outreach.camluk.co.za>` |
| `OUTREACH_ENABLED` | `true` lets approved campaigns send. Default off. Each business must also switch outreach on (test mode first). See [n8n/README.md](n8n/README.md#going-live-with-outreach) |
| `OUTREACH_REPLY_TO` | Mailbox that receives replies (read by the n8n inbound workflow) |
| `REPLY_CLASSIFIER_MODEL` | Model for classifying replies when `ANTHROPIC_API_KEY` is set (default `claude-haiku-5-5`) |

Website research uses `CamlukResearchBot/1.0`, follows robots.txt, waits at least 5 seconds between requests to a site, fetches only public pages on ports 80/443 (never internal addresses), and stores a short excerpt plus a content hash as evidence. Owners and admins can block domains under the engine API (`/api/engine/blocked-domains`).

Run the worker on its own with `npm run start:worker --workspace=@camluk/api` (or `dev:worker` locally). Without `DATABASE_URL` the engine routes answer 503 and the rest of the app works as before.

## Testing

```bash
npm run format:check                        # Prettier
npm run test --workspace=@camluk/api         # unit + static migration checks (no secrets needed)
npm run typecheck --workspace=@camluk/api    # API and test sources
DATABASE_URL=postgres://postgres:postgres@localhost:5432/postgres \
  npm run test:db --workspace=@camluk/api    # migrations, RLS, grants, tenant keys
npm run lint --workspace=web
```

`test:db` creates a throwaway database, applies a small Supabase role/auth shim and every migration, and checks the security guarantees.

## Production checks

CI (`.github/workflows/ci.yml`) runs on every pull request and on pushes to `main` and `feature/ai-business-engine-foundation`:

1. Formatting, API build and typecheck, unit and static tests
2. Web lint and production build
3. `npm audit --audit-level=high`
4. Database job: Postgres 17, all migrations from scratch, RLS / grants / tenant-isolation tests

Before production launch, verify:

- Supabase production project and backups
- production `CORS_ORIGINS`
- Meta webhook verification and app secret
- live WhatsApp access token
- HTTPS for web and API
- server-side secrets configured outside source control
- outbound WhatsApp delivery tested with a real Meta number
- webhook retry/idempotency tested
- monitoring and error logging enabled

## Current MVP boundary

The core flow is implemented:

`WhatsApp inbound -> customer -> conversation -> message -> automation -> lead -> duplicate protection`

Remaining production integrations include live Meta credentials, delivery-status handling, richer media messages, background webhook processing, and multi-business WhatsApp channel configuration.
