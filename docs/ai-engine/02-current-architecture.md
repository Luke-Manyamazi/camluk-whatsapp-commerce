# 2. Current architecture (as of `047658a`)

```mermaid
flowchart LR
  subgraph Browser
    WEB["Next.js dashboard<br/>apps/web<br/>(client components)"]
  end

  subgraph Meta
    WA["WhatsApp Cloud API"]
  end

  subgraph Render["Render (free plan, Oregon)"]
    API["Express API<br/>apps/api"]
  end

  subgraph Supabase
    AUTH["Supabase Auth"]
    PG[("Postgres 17<br/>public schema")]
    REST["PostgREST<br/>(anon key reachable)"]
  end

  WEB -- "Supabase login<br/>(anon key)" --> AUTH
  WEB -- "Bearer JWT + X-Business-Id" --> API
  API -- "getUser(token)" --> AUTH
  API -- "service-role client<br/>(bypasses RLS)" --> PG
  WA -- "POST /api/whatsapp/webhook<br/>X-Hub-Signature-256" --> API
  API -- "Graph API send" --> WA
  REST -. "tables without RLS<br/>are exposed (F1)" .-> PG
```

## Request path (dashboard)

```mermaid
sequenceDiagram
  participant B as Browser
  participant A as API (requireAuth)
  participant S as Supabase Auth
  participant D as Postgres
  B->>A: GET /api/leads (Bearer, X-Business-Id)
  A->>S: auth.getUser(token)
  A->>D: business_memberships where user_id [and business_id]
  A->>D: businesses.status = 'active'?
  A->>D: leads where business_id = req.auth.businessId
  A-->>B: 200 JSON
```

## Inbound WhatsApp path (synchronous)

`POST /webhook` → verify HMAC → parse → resolve channel by `phone_number_id` → upsert customer → find or create conversation → insert message (dedupe on `external_message_id`) → evaluate keyword rules → execute action → optionally send reply through Meta → write `automation_logs` → `200`.

Everything happens inside Meta's HTTP request. There is no stored event and no retry (finding F8).

## Data model (tenant-owned tables)

```mermaid
erDiagram
  businesses ||--o{ business_memberships : has
  businesses ||--|| business_settings : has
  businesses ||--|| business_onboarding : has
  businesses ||--o{ services : offers
  businesses ||--o{ customers : has
  businesses ||--o{ whatsapp_channels : has
  customers ||--o{ conversations : has
  conversations ||--o{ messages : has
  customers ||--o{ leads : has
  businesses ||--o{ automation_rules : has
  automation_rules ||--o{ automation_logs : logs
  platform_admins }o--|| auth_users : is
```

Tenant isolation is enforced **only in application code**. Every service function receives `businessId` from `req.auth` and adds `.eq("business_id", businessId)`. The database itself does not enforce it, because the service-role key bypasses RLS.
