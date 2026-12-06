import type { Queryable } from "../db.js";
import { onExecutionFinished, type WorkflowExecution } from "../integrations/n8n/executions.js";

/** Applies a finished send_email run to its outreach message. */
export async function applySendResult(db: Queryable, execution: WorkflowExecution): Promise<void> {
  if (execution.subject_type !== "outreach_message" || !execution.subject_id) return;
  const status =
    execution.status === "succeeded"
      ? "sent"
      : execution.status === "timed_out"
        ? "unconfirmed"
        : execution.status === "failed"
          ? "failed"
          : null;
  if (!status) return;
  const providerMessageId =
    typeof execution.response?.providerMessageId === "string"
      ? execution.response.providerMessageId.slice(0, 200)
      : null;
  const { rows } = await db.query<{ campaign_prospect_id: string; campaign_id: string }>(
    `update public.outreach_messages
        set status = $3,
            sent_at = case when $3 = 'sent' then now() else sent_at end,
            provider_message_id = coalesce($4, provider_message_id),
            status_reason = $5
      where business_id = $1 and id = $2 and status = 'sending'
      returning campaign_prospect_id, campaign_id`,
    [
      execution.business_id,
      execution.subject_id,
      status,
      providerMessageId,
      status === "sent"
        ? null
        : status === "unconfirmed"
          ? "No confirmation from n8n; check the provider before resending."
          : execution.error,
    ],
  );
  const message = rows[0];
  if (!message) return;
  if (status === "sent") {
    await db.query(
      `update public.campaign_prospects set stage = 'contacted'
        where business_id = $1 and id = $2 and stage = 'approved'`,
      [execution.business_id, message.campaign_prospect_id],
    );
  }
  // A campaign is complete once nothing is left to send.
  await db.query(
    `update public.prospect_campaigns c set status = 'completed'
      where c.business_id = $1 and c.id = $2 and c.status = 'active'
        and not exists (select 1 from public.outreach_messages m
                         where m.business_id = c.business_id and m.campaign_id = c.id
                           and m.status in ('scheduled', 'sending'))`,
    [execution.business_id, message.campaign_id],
  );
}

let registered = false;

/** Registers outreach completion hooks once per process (API and worker). */
export function registerOutreachHooks(): void {
  if (registered) return;
  registered = true;
  onExecutionFinished("send_email", applySendResult);
}
