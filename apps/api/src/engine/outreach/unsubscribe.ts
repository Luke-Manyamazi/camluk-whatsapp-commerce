import type pg from "pg";
import { withTransaction } from "../db.js";
import { recordAudit } from "../governance/audit.js";
import { hashToken } from "./content.js";
import { cancelScheduledForEmail, suppressEmail } from "./messages.js";

/**
 * Applies an opt-out from an email's unsubscribe link or one-click header. Idempotent:
 * repeating it changes nothing. The address is suppressed for the whole business,
 * permanently, and anything still scheduled to it is cancelled (doc 05 §5.8).
 */
export async function applyUnsubscribe(
  db: pg.Pool,
  token: string,
  via: "link" | "one_click",
): Promise<{ found: boolean; businessName?: string }> {
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) return { found: false };
  return withTransaction(db, async (tx) => {
    const { rows } = await tx.query<{
      id: string;
      business_id: string;
      campaign_id: string;
      campaign_prospect_id: string;
      prospect_company_id: string;
      to_email: string;
      test_delivery: boolean;
      business_name: string;
    }>(
      `select m.id, m.business_id, m.campaign_id, m.campaign_prospect_id, m.prospect_company_id,
              m.to_email, m.test_delivery, b.name as business_name
         from public.outreach_messages m
         join public.businesses b on b.id = m.business_id
        where m.unsubscribe_token_hash = $1
        for update of m`,
      [hashToken(token)],
    );
    const message = rows[0];
    if (!message) return { found: false };

    const inserted = await tx.query(
      `insert into public.outreach_events
         (business_id, message_id, campaign_id, prospect_company_id, type, from_email,
          classification, classified_by, handled, external_ref)
       values ($1, $2, $3, $4, 'unsubscribe', $5, 'unsubscribe', 'rules', true, $6)
       on conflict (business_id, external_ref) do nothing`,
      [
        message.business_id,
        message.id,
        message.campaign_id,
        message.prospect_company_id,
        message.to_email,
        `unsubscribe:${message.id}`,
      ],
    );
    if (!inserted.rowCount) return { found: true, businessName: message.business_name };

    // A test delivery went to the tester, not the prospect: record it, suppress nothing.
    if (!message.test_delivery) {
      await suppressEmail(
        tx,
        message.business_id,
        message.to_email,
        "opt_out",
        `unsubscribe_${via}`,
      );
      await cancelScheduledForEmail(tx, message.business_id, message.to_email, "opted out");
      await tx.query(
        `update public.campaign_prospects set stage = 'opted_out'
          where business_id = $1 and id = $2`,
        [message.business_id, message.campaign_prospect_id],
      );
    }
    await recordAudit(tx, {
      businessId: message.business_id,
      actorType: "system",
      action: "outreach.unsubscribed",
      targetType: "outreach_message",
      targetId: message.id,
      metadata: { via, testDelivery: message.test_delivery },
    });
    return { found: true, businessName: message.business_name };
  });
}
