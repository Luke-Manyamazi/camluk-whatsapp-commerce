import crypto from "node:crypto";
import { payloadHash } from "../integrity.js";

/** What an approval covers for one email. */
export function messageContentHash(message: { to: string; subject: string; body: string }): string {
  return payloadHash({
    to: message.to.toLowerCase(),
    subject: message.subject,
    body: message.body,
  });
}

export function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

/** A random unsubscribe token; only its hash is stored. */
export function newUnsubscribeToken(): { token: string; hash: string } {
  const token = crypto.randomBytes(24).toString("base64url");
  return { token, hash: hashToken(token) };
}

export function unsubscribeUrl(publicApiUrl: string, token: string): string {
  return `${publicApiUrl.replace(/\/+$/, "")}/api/outreach/unsubscribe?t=${encodeURIComponent(token)}`;
}

/**
 * The approved pitch plus the footer every outreach email must carry: who is sending,
 * where they are, why the recipient is getting it, and a working opt-out (doc 05 §5.8).
 */
export function composeOutreachText(input: {
  body: string;
  senderName: string;
  postalAddress: string;
  unsubscribeUrl: string;
}): string {
  return [
    input.body.trim(),
    "",
    "—",
    `${input.senderName} · ${input.postalAddress}`,
    "You are receiving this business email because your company's contact details are published on its website.",
    `To stop hearing from us, reply "unsubscribe" or use this link: ${input.unsubscribeUrl}`,
  ].join("\n");
}
