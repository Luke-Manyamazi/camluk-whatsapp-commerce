# Camluk WhatsApp Commerce

WhatsApp-first business automation platform for Camluk Technologies.

> **In progress: Camluk AI Business Engine.** This repository is evolving into a multi-tenant AI business engine with controlled autonomy. The architecture proposal, repository audit and milestone plan are in [`docs/ai-engine/`](docs/ai-engine/README.md). The existing WhatsApp and CRM functionality below is unchanged.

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
apps/web      Next.js dashboard
apps/api      Express + TypeScript API
packages/shared shared types/utilities
database/     database documentation/migrations
supabase/     Supabase project migrations
```

## Local development

Requirements: Node.js 20+ and npm.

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

Apply the Supabase migrations in `supabase/migrations` in order. The schema includes business memberships, customers, conversations, messages, leads, automation rules/logs, settings, customer tags and WhatsApp message metadata.

## Production checks

CI runs on pushes to `main` and `feature/camluk-dashboard`, and on pull requests to `main`.

CI currently validates:

1. npm dependency installation
2. API TypeScript build
3. web lint
4. web production build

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
