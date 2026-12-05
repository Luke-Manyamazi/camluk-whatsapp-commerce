# 8. Business logic and tools

## 8.1 Principles

1. **Code holds rules; AI makes judgements.** Deduplication, score totals, send limits, opt-outs, business hours, money and state transitions are deterministic code. Models read websites, rate signals, draft pitches and classify replies. Models recommend; code decides.
2. **One customer journey.** Prospect → Contacted → Engaged → Opportunity → Won/Lost → Customer → Repeat. Inbound WhatsApp leads and outbound prospects end up in the same opportunity pipeline.
3. **Explicit state machines.** Every lifecycle (lead, conversation, campaign, outreach message, task, approval, opportunity) has a declared transition table applied by one function. Every transition is logged with its actor.
4. **Rules are per-business configuration.** The ideal customer profile (ICP), scoring weights, offerings, limits, cadence, business hours, approval thresholds and tone of voice are data, not code. This lets other businesses use the engine later without code changes.
5. **Every claim has evidence.** Scores and pitches link to `prospect_evidence` rows. A claim with no source is rejected.
6. **Learning loop.** Won/lost reasons and reply outcomes are fed back into the ICP and scoring weights every month.

## 8.2 Domain model (target)

| Concept | Today | Target |
| --- | --- | --- |
| Account (company) | — (customers are people, keyed by phone) | `prospect_companies` now; a shared account concept when prospects convert |
| Contact | `customers` (phone), `prospect_contacts` | Both are kept and linked to an account |
| Opportunity | `leads` (inbound only) | `leads` evolves into opportunities with `value_minor`, `currency`, `expected_close`, `lost_reason`; outbound prospects that reply are promoted into it |
| Timeline | Messages per conversation | One timeline per account: WhatsApp, email, notes, tasks, agent actions |

Money is stored as integer minor units with an ISO currency (`USD`, `ZWG`). Timestamps are stored in UTC and shown in `Africa/Harare`.

## 8.3 Camluk ICP (template for Luke to fill in)

```yaml
industries: [retail, schools, clinics, logistics, hospitality, professional_services]
staff_range: [5, 200]
regions: [Harare, Bulawayo]
need_signals:            # each is detected by the Business Analyst with evidence
  - orders_via_whatsapp_or_phone_only
  - no_or_outdated_website
  - manual_bookings
  - hiring_admin_or_data_entry
  - multiple_branches
disqualifiers: [government_entity, competitor, no_business_contact]
```

## 8.4 Scoring (explainable)

`score = round(100 × (w_fit·fit + w_need·need + w_reach·reach) × confidence)`

| Component | Range | Source |
| --- | --- | --- |
| Fit | 0–1 | ICP match (industry, size, region); calculated in code from extracted fields |
| Need | 0–1 | Need signals the model rated, each tied to evidence IDs |
| Reachability | 0–1 | A valid business contact exists and is not suppressed |
| Confidence | 0.5–1 | Evidence quality and freshness |

Weights are per-business configuration. The breakdown and reasons are stored in `prospect_scores.criteria`.

## 8.5 Offer packages (template)

| Package | Problem | Outcome | Typical range | Proof |
| --- | --- | --- | --- | --- |
| WhatsApp ordering assistant | Orders lost in chats | Orders captured 24/7 | _fill in_ | Camluk's own WhatsApp engine |
| Booking system | Double bookings, phone tag | Self-service bookings | _fill in_ | _fill in_ |
| Stock & POS system | Stock-outs, cash leakage | Daily stock and sales view | _fill in_ | _fill in_ |
| AI customer support | Slow replies | Instant first response | _fill in_ | _fill in_ |
| Website + Google Business | Not findable online | Inbound enquiries | _fill in_ | _fill in_ |

Packages extend the existing `services` table (outcome, price range, proof fields). The Solution Matcher matches against packages, not free-text categories.

## 8.6 Sales cadence and reply handling

- **Cadence:** initial email, then at most 2 follow-ups 3–5 business days apart. Sent only between 08:00 and 17:00 Harare time, Monday to Friday. Stop on any reply, bounce, complaint or opt-out.
- **Reply classes:** `interested` (notify a human now and send a booking link; target response under 1 hour), `not_now` (re-engage in 60–90 days), `wrong_person` (ask for a referral), `not_interested` (close as lost), `unsubscribe` (suppress immediately).
- **Channels:** email for cold outreach. WhatsApp only for warm or opted-in contacts, because Meta requires approved templates for business-initiated messages and allows free-form replies only within the 24-hour window.

## 8.7 Metrics

North Star: **qualified meetings booked per week.**
Supporting metrics: reply rate, positive reply rate, meeting → won rate, cost per meeting (including model spend), time to first human response, bounce and complaint rates (deliverability guard rails).

## 8.8 Agent tool catalogue

Design rules: one small job per tool; typed input and output (Zod); idempotent; declares a risk class; returns facts, never instructions.

| Group | Tools | Risk class |
| --- | --- | --- |
| Research | `discovery.search`, `web.fetch`, `evidence.record` | external_read / internal_write |
| Prospects | `prospects.create_candidate`, `prospects.find_duplicates`, `prospects.update_profile`, `prospects.score`, `prospects.match_offer` | internal_write / read |
| Catalogue | `services.list` | read |
| Writing | `pitches.draft`, `pitches.validate_claims` | internal_write / read |
| Campaigns | `campaign.propose`, `suppression.check`, `outreach.schedule` | internal_write / read |
| Sending | `outreach.send` | **external_write (approval-gated)** |
| Replies | `replies.classify`, `opportunity.create`, `meeting.propose` | internal_write |
| CRM | `customers.promote`, `notes.add`, `tasks.create_for_human` | internal_write |
| Reporting | `reports.campaign_metrics`, `reports.write` | read / internal_write |
| Sensitive | `quote.create`, `discount.apply`, `invoice.send` | **sensitive (owner approval, always)** |

## 8.9 External tool stack (accepted)

| Need | Tool |
| --- | --- |
| Workflows and integrations | n8n Cloud |
| Models | Anthropic: Sonnet for agents, Haiku for extraction and classification |
| Discovery | Google Places API + curated seed lists |
| Outreach email | Transactional provider (Postmark / Resend / SES) on `outreach.camluk.co.za`, through n8n |
| Business email | Google Workspace (unchanged, kept separate) |
| Meetings | Cal.com or Google Calendar booking page |
| WhatsApp | Meta Cloud API (existing) |
| Payments (later) | Paynow (local, EcoCash) + Stripe (international) |
| Errors | Sentry |
| Product analytics and feature flags | PostHog |
| Uptime | Better Stack or UptimeRobot |
| DB / Auth / Hosting | Supabase + Render (existing) |

Rule: add a tool only if it removes real work or risk.
