import type { Queryable } from "../db.js";
import { redact } from "../integrity.js";

export type ActorType = "user" | "platform_admin" | "agent" | "system" | "n8n";

export interface AuditEvent {
  businessId: string | null;
  actorType: ActorType;
  actorId?: string | null;
  action: string;
  targetType?: string;
  targetId?: string;
  objectiveId?: string | null;
  taskId?: string | null;
  approvalId?: string | null;
  ip?: string | null;
  metadata?: Record<string, unknown>;
}

/** Append-only, attributable record of a significant action (docs/ai-engine/05). */
export async function recordAudit(db: Queryable, event: AuditEvent): Promise<void> {
  await db.query(
    `insert into public.audit_events
       (business_id, actor_type, actor_id, action, target_type, target_id,
        objective_id, task_id, approval_id, ip, metadata)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
    [
      event.businessId,
      event.actorType,
      event.actorId ?? null,
      event.action,
      event.targetType ?? null,
      event.targetId ?? null,
      event.objectiveId ?? null,
      event.taskId ?? null,
      event.approvalId ?? null,
      event.ip ?? null,
      redact(event.metadata ?? {}),
    ],
  );
}

export type TaskEventType =
  | "status_change"
  | "model_call"
  | "tool_call"
  | "tool_result"
  | "delegation"
  | "policy_decision"
  | "approval"
  | "error"
  | "note";

/** Fine-grained task timeline entry. Payloads are redacted and size-bounded. */
export async function recordTaskEvent(
  db: Queryable,
  businessId: string,
  taskId: string,
  type: TaskEventType,
  payload: Record<string, unknown> = {},
): Promise<void> {
  await db.query(
    `insert into public.agent_task_events (business_id, task_id, type, payload)
     values ($1, $2, $3, $4)`,
    [businessId, taskId, type, redact(payload)],
  );
}
