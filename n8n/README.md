# n8n workflows for the Camluk AI Business Engine

n8n runs the steps that touch the outside world (sending email). The Camluk API decides
*what* happens and records every run; n8n only executes. Each run is signed in both
directions (docs/ai-engine/05 §5.6):

```
API ──signed trigger (N8N_SIGNING_SECRET)──▶ n8n webhook ──▶ email provider
 ▲                                                │
 └────────signed callback (N8N_CALLBACK_SECRET)───┘
```

| File | Webhook path | What it does |
| --- | --- | --- |
| `workflows/camluk-echo.json` | `camluk-echo` | Round-trip check: verifies the signature and calls back with the input |
| `workflows/camluk-send-email.json` | `camluk-send-email` | Sends one email through Resend and calls back with the provider message id |

The JavaScript inside both files is tested in CI against the API's signer and callback
schema (`apps/api/test/static/n8n-workflows.test.ts`).

## Set up

1. **Generate two different secrets** (at least 32 characters each), for example with
   `openssl rand -hex 32` run twice.
2. **On Render, API service → Environment**, add:

   | Key | Value |
   | --- | --- |
   | `N8N_WEBHOOK_BASE_URL` | Your n8n address, e.g. `https://camluk.app.n8n.cloud` |
   | `N8N_SIGNING_SECRET` | Secret 1 |
   | `N8N_CALLBACK_SECRET` | Secret 2 |
   | `OUTREACH_FROM` | Sender, e.g. `Camluk Technologies <hello@outreach.camluk.co.za>` |

   The callback address is taken from `RENDER_EXTERNAL_URL` automatically (set
   `PUBLIC_API_URL` to override it).
3. **In n8n, import** both files (*Workflows → Import from file*).
4. In each workflow, open **Camluk settings** and paste Secret 1 into `signingSecret` and
   Secret 2 into `callbackSecret`. Anyone who can edit these workflows can see the
   secrets, so keep n8n access to owners.
5. **Email provider (send-email workflow only).** Create a [Resend](https://resend.com)
   account, verify the sending domain (e.g. `outreach.camluk.co.za`: add the DNS records
   Resend shows), and create an API key. In n8n, open **Send with Resend → Credential →
   Create new → Header Auth** with name `Authorization` and value `Bearer re_…`.
   The key lives only in n8n's credential store.
6. **Activate** both workflows.
7. **Test from the dashboard:** *Engine settings → Integrations → Run round-trip check*,
   then *Send a test email to me*. Each run shows *succeeded*, or the error n8n reported.

## Contract

Trigger (`POST {N8N_WEBHOOK_BASE_URL}/webhook/{path}`), headers `x-camluk-timestamp`,
`x-camluk-signature` = hex HMAC-SHA256(signing secret, `timestamp + "." + body`),
`x-camluk-idempotency-key` = execution id:

```json
{ "executionId": "uuid", "businessId": "uuid", "workflowKey": "send_email", "attempt": 1,
  "callbackUrl": "https://…/api/integrations/n8n/callback",
  "input": { "from": "…", "to": "…", "subject": "…", "text": "…", "html": "optional",
             "replyTo": "optional", "headers": { "List-Unsubscribe": "optional" }, "purpose": "test" } }
```

Callback (`POST callbackUrl`), signed the same way with the **callback** secret:

```json
{ "executionId": "uuid", "businessId": "uuid", "status": "succeeded" | "failed",
  "output": { "provider": "resend", "providerMessageId": "…" }, "error": "when failed",
  "n8nExecutionId": "123" }
```

Answers: `401` bad or stale signature, `404` unknown run, `409` business mismatch,
`200` recorded (or ignored because the run already finished).

## Retries and duplicates

- The API retries a trigger that n8n rejected with 5xx/429 or could not be reached, with
  backoff. The send step passes the execution id to Resend as `Idempotency-Key`, so a
  retried run does not send twice.
- A send that never calls back is marked **timed out**, not retried: the provider may have
  accepted it. The echo check is retried.

## Using another email provider

Replace **Send with Resend** with your provider's node or HTTP call, and adjust
**Build signed callback** so it reads the provider's message id. Keep the idempotency key
if the provider supports one.
