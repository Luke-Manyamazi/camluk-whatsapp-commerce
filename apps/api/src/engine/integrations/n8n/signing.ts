import crypto from "node:crypto";

/**
 * HMAC signing for n8n traffic (doc 05 §5.6). Requests to n8n are signed with
 * N8N_SIGNING_SECRET; callbacks from n8n with the separate N8N_CALLBACK_SECRET, so a
 * leaked trigger secret cannot forge results.
 *
 *   X-Camluk-Timestamp: unix seconds
 *   X-Camluk-Signature: hex(HMAC-SHA256(secret, `${timestamp}.${rawBody}`))
 */
export const TIMESTAMP_HEADER = "x-camluk-timestamp";
export const SIGNATURE_HEADER = "x-camluk-signature";
export const IDEMPOTENCY_HEADER = "x-camluk-idempotency-key";
export const MAX_CLOCK_SKEW_SECONDS = 300;

export function signPayload(secret: string, timestamp: number, rawBody: string | Buffer): string {
  return crypto.createHmac("sha256", secret).update(`${timestamp}.`).update(rawBody).digest("hex");
}

export type SignatureCheck =
  { ok: true } | { ok: false; reason: "missing" | "stale_timestamp" | "bad_signature" };

export function verifySignature(
  secret: string,
  headers: { timestamp?: string | null; signature?: string | null },
  rawBody: string | Buffer,
  nowSeconds = Math.floor(Date.now() / 1000),
): SignatureCheck {
  const { timestamp, signature } = headers;
  if (
    !timestamp ||
    !signature ||
    !/^\d{9,12}$/.test(timestamp) ||
    !/^[0-9a-f]{64}$/.test(signature)
  ) {
    return { ok: false, reason: "missing" };
  }
  if (Math.abs(nowSeconds - Number(timestamp)) > MAX_CLOCK_SKEW_SECONDS) {
    return { ok: false, reason: "stale_timestamp" };
  }
  const expected = Buffer.from(signPayload(secret, Number(timestamp), rawBody), "hex");
  const given = Buffer.from(signature, "hex");
  return expected.length === given.length && crypto.timingSafeEqual(expected, given)
    ? { ok: true }
    : { ok: false, reason: "bad_signature" };
}
