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

## 8.3 Camluk ideal customer profile

Source: camluk.co.za (Clients, Services, About and Why Choose sections), December 2026. Luke should review it.

```yaml
regions: [Harare, Bulawayo, "Southern Africa", remote]
sizes: [startups, small_business, growing_companies]      # roughly 3–200 staff
industries:                                                # as listed on the website
  [retail_and_shops, restaurants, butcheries, schools, salons_and_services,
   farms_and_agriculture, healthcare, professional_services, logistics, manufacturing]
need_signals:            # each detected with cited evidence
  - relies_on_paper_or_spreadsheets            # "still relies heavily on paper, spreadsheets"
  - orders_or_enquiries_via_whatsapp_or_phone  # "scattered WhatsApp conversations"
  - no_or_outdated_website                     # strong fit for Web Development and NuSite
  - manual_bookings_or_attendance
  - multiple_branches_or_staff_without_shared_system
  - stock_or_job_tracking_done_by_hand         # see the optical lab and maintenance case studies
  - visible_it_issues_or_no_it_staff
disqualifiers: [government_entity, competitor_it_or_software_house, no_business_contact]
```

## 8.4 Scoring (explainable)

`score = round(100 × (w_fit·fit + w_need·need + w_reach·reach) × confidence)`

| Component | Range | Source |
| --- | --- | --- |
| Fit | 0–1 | ICP match (industry, size, region); calculated in code from extracted fields |
| Need | 0–1 | Need signals rated by the model, each tied to evidence IDs |
| Reachability | 0–1 | A valid business contact exists and is not suppressed |
| Confidence | 0.5–1 | Evidence quality and freshness |

Weights are configured per business. The breakdown and reasons are stored in `prospect_scores.criteria`.

## 8.5 Camluk's offerings (from the website)

These match the `services` table (`supabase/seed.sql`). The Solution Matcher chooses from these and only these.

| Offering | Category | Problem it solves | Typical signal | Proof / reference work |
| --- | --- | --- | --- | --- |
| Business Software | `business-software` | Paper, spreadsheets and disconnected WhatsApp messages for customers, orders, stock, balances, reporting | Paper/spreadsheet processes; stock or job tracking by hand | Optical Lab Fitter Boards; Lab Late Jobs Tracking; Preschool & Daycare Manager |
| AI, Automation & Cloud | `ai-automation` | Repetitive admin, manual reports, no integrations; AI assistants, analytics, strategy | Manual reporting; repetitive enquiries; data in many places | AI Maintenance Platform (on-premise LLM, IoT, RAG) |
| WhatsApp Commerce | `whatsapp-commerce` | Enquiries and orders lost in chats; no follow-up; no visibility | "Order on WhatsApp" / phone-only ordering | Camluk's own WhatsApp Commerce platform |
| Web Development | `web-development` | No credible website; site does not capture enquiries | No or outdated website | Portfolio: CYFOverflow, Pop & Chill, real-time chat, quote generator |
| IT Support & Systems | `it-support` | Downtime from devices, Microsoft 365, networks, backups, security | No IT staff; small office with many devices | — |
| NuSite | `ai-products` | Outdated website, fast modernisation | Outdated website (cheap entry offer) | Free / $10 / $20 per month |
| Chenesa | `ai-products` | Inbox overload | — (rarely a lead with a prospect) | Free / $7 / $15 per month |
| Camluk Academy | `training` | Staff lack basic computer skills | Schools, small offices | Introduction to Computers course |

Outreach leads with the prospect's evidenced problem and **one** offering. NuSite and Web Development are natural first offers for prospects with outdated sites. Business Software and WhatsApp Commerce suit prospects that take orders by phone or WhatsApp. Prices are quoted only where the website publishes them (NuSite, Chenesa); any other pricing is a sensitive action that needs the owner's approval.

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
