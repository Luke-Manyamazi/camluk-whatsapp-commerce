# 7. Dependencies, risks and open decisions

## 7.1 Decisions

**All of D1–D9 were accepted with the recommended defaults on 2026-12-05.** Owner actions that can't be done from the codebase: verify production RLS (F1), create the staging Supabase project and Render services (D6/D7), open the n8n Cloud, email provider and Google Places accounts (D2–D4), and get legal advice on POTRAZ (D8).

| # | Decision | Needed by | Accepted |
| --- | --- | --- | --- |
| **D1** | Confirm the eight specialist agents (doc 03 §3.4) | M1 | Accept as proposed. They are data, so they can change later |
| **D2** | Business discovery source for Zimbabwe | M2 | Google Places API (Text Search, filtered to `ZW`) as the main source, plus a manually curated seed list. Directory sites only where their terms allow automated access. **Amended 2026-12-06:** Claude web search (Anthropic server tool) is the alternative source when Places is not configured. Its results are kept only when the business's own website, or the page naming it, came back from the search, and directory, social and news domains are rejected. Search runs on Anthropic's side, so our robots/SSRF policy applies from the crawl step on, as before |
| **D3** | Email provider for outreach | M3 | A dedicated sending subdomain (e.g. `outreach.camluk.co.za`) on a transactional provider with reply/bounce webhooks (Resend, Postmark or Amazon SES), called through n8n. Don't send cold outreach from the main Google Workspace mailbox, because a reputation hit would affect normal business email |
| **D4** | n8n hosting | M3 | n8n Cloud (Starter) for validation: no ops, fast to start. Move to self-hosted on Render later if cost or data residency requires it |
| **D5** | Model provider(s) and budget | M1 | Anthropic as the main provider (Claude Sonnet for agents, Haiku for extraction and classification), behind the provider interface. Set a monthly cap per business |
| **D6** | Render plan changes | M1 | Move the API off the free plan (it sleeps, which hurts webhooks) and add a Starter background worker. Roughly two paid instances in total |
| **D7** | Staging environment | M0 | A second Supabase project + Render preview/staging services. Required by "do not deploy untested changes" |
| **D8** | Data-protection position | Before M5 | Confirm POTRAZ data-controller licensing and the cross-border transfer notice with counsel |
| **D9** | Base branch for engine PRs | M0 | Milestone PRs target `feature/ai-business-engine-foundation`; the branch merges into `main` at each milestone exit. (`feature/camluk-dashboard` is stale) |

## 7.2 External dependencies

| Dependency | Used for | Credential location |
| --- | --- | --- |
| Supabase (existing) | DB, Auth, queue | Render environment variables |
| Render (existing) | API, worker, web | — |
| Model provider API | Agent runtime | `ANTHROPIC_API_KEY` (Render worker environment only) |
| n8n | Workflow execution | `N8N_WEBHOOK_BASE_URL`, `N8N_SIGNING_SECRET`, `N8N_CALLBACK_SECRET` (environment); provider credentials inside n8n |
| Email provider | Outreach | Inside n8n only |
| Discovery API (D2) | Market discovery | Worker environment variable |
| Docker in GitHub Actions | Local Supabase for DB tests | — |

## 7.3 Risks

| Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- |
| F1: production tables exposed through the anon key | Unknown (verify now) | **Critical** | Verify today; the M0 RLS migration; anon-key regression test |
| Production schema differs from the migrations (F3) | High | High | Before M0's consolidation migration, dump the production schema (`supabase db dump --schema public`) and diff it. Write the migration to converge, using `if not exists` everywhere |
| Engine scope crowds out the MVP's open production work (#11, #12, #4) | Medium | Medium | M0 delivers part of #7, #8 and #21. The queue in M1 can later absorb #12 (webhook outbox). Keep the existing WhatsApp flow untouched |
| Prompt injection from crawled sites causes an unwanted action | Medium | High | Policy-level gating, not prompt-level; external_write always needs approval; injection fixtures in CI |
| Email deliverability or domain reputation damage | Medium | High | Separate sending subdomain, SPF/DKIM/DMARC, warm-up, low daily limits (e.g. 20/day at first), bounce/complaint auto-suppression |
| Legal non-compliance in outreach | Medium | High | D8 before M5; opt-out in every email; B2B role addresses; retention purge; evidence trail of lawful basis |
| LLM cost overrun | Medium | Medium | Per-task and per-business budgets; Haiku for bulk extraction; caching extracted profiles per domain |
| Hallucinated facts in pitches | Medium | Medium | Pitches must cite evidence IDs; a validator rejects drafts whose claims have no cited evidence; human approval |
| Thin data on Zimbabwean SMEs (many have no website) | High | Medium | Accept businesses with only a directory listing as lower-confidence; allow manual seed lists; WhatsApp-first outreach later (separate approval track) |
| Postgres queue contention at scale | Low (now) | Low | `SKIP LOCKED` plus indexes; revisit at about 50 tasks/s |
| Single maintainer and review bandwidth | High | Medium | Small PRs (≤ ~600 changed lines), with acceptance criteria per PR |

## 7.4 Assumptions

- Camluk is the only active tenant until validation. Multi-tenant controls are built and tested from M0 anyway.
- Agents run server-side in the worker only. The browser never calls a model provider.
- Outreach channel for this slice is **email only**. Outbound WhatsApp to prospects is out of scope, because Meta requires opt-in and approved templates for business-initiated messages.
