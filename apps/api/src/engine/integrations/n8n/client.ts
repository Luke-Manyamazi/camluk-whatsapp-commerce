import { IDEMPOTENCY_HEADER, SIGNATURE_HEADER, TIMESTAMP_HEADER, signPayload } from "./signing.js";

export interface TriggerBody {
  executionId: string;
  businessId: string;
  workflowKey: string;
  attempt: number;
  callbackUrl: string;
  input: Record<string, unknown>;
}

export type TriggerResult =
  | { accepted: true; n8nExecutionId: string | null }
  | { accepted: false; error: string; retryable: boolean };

type FetchLike = (
  url: string,
  init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal },
) => Promise<{ ok: boolean; status: number; text(): Promise<string> }>;

export interface N8nConfig {
  webhookBaseUrl: string;
  signingSecret: string;
  callbackSecret: string;
  callbackUrl: string;
}

/** Reads n8n settings; null when the integration is not configured on this server. */
export function n8nConfigFromEnv(env = process.env): N8nConfig | null {
  const webhookBaseUrl = env.N8N_WEBHOOK_BASE_URL?.trim();
  const signingSecret = env.N8N_SIGNING_SECRET?.trim();
  const callbackSecret = env.N8N_CALLBACK_SECRET?.trim();
  const publicApiUrl = env.PUBLIC_API_URL?.trim() || env.RENDER_EXTERNAL_URL?.trim();
  if (!webhookBaseUrl || !signingSecret || !callbackSecret || !publicApiUrl) return null;
  if (signingSecret === callbackSecret) {
    throw new Error("N8N_SIGNING_SECRET and N8N_CALLBACK_SECRET must be different.");
  }
  if (signingSecret.length < 32 || callbackSecret.length < 32) {
    throw new Error("n8n secrets must be at least 32 characters long.");
  }
  return {
    webhookBaseUrl: webhookBaseUrl.replace(/\/+$/, ""),
    signingSecret,
    callbackSecret,
    callbackUrl: `${publicApiUrl.replace(/\/+$/, "")}/api/integrations/n8n/callback`,
  };
}

/** Signed trigger for n8n webhook workflows. Holds no provider credentials. */
export class N8nClient {
  constructor(
    readonly config: N8nConfig,
    private readonly fetchImpl: FetchLike = globalThis.fetch as unknown as FetchLike,
  ) {}

  async trigger(path: string, body: TriggerBody): Promise<TriggerResult> {
    const raw = JSON.stringify(body);
    const timestamp = Math.floor(Date.now() / 1000);
    try {
      const response = await this.fetchImpl(`${this.config.webhookBaseUrl}/webhook/${path}`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          [TIMESTAMP_HEADER]: String(timestamp),
          [SIGNATURE_HEADER]: signPayload(this.config.signingSecret, timestamp, raw),
          [IDEMPOTENCY_HEADER]: body.executionId,
        },
        body: raw,
        signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok) {
        const detail = (await response.text().catch(() => "")).slice(0, 200);
        // 4xx other than 429 means the workflow is missing or misconfigured: retrying won't help.
        const retryable = response.status >= 500 || response.status === 429;
        return { accepted: false, error: `n8n answered ${response.status}: ${detail}`, retryable };
      }
      const text = await response.text().catch(() => "");
      let n8nExecutionId: string | null = null;
      try {
        const parsed = JSON.parse(text) as { executionId?: unknown };
        if (typeof parsed.executionId === "string" || typeof parsed.executionId === "number") {
          n8nExecutionId = String(parsed.executionId).slice(0, 100);
        }
      } catch {
        // n8n's default webhook answer is not JSON; that is fine.
      }
      return { accepted: true, n8nExecutionId };
    } catch (error) {
      return {
        accepted: false,
        error: `n8n unreachable: ${error instanceof Error ? error.message : "unknown error"}`,
        retryable: true,
      };
    }
  }
}
