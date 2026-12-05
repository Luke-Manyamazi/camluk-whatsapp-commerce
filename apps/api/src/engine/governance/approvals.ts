import type pg from "pg";
import { EngineError, type Queryable, withTransaction } from "../db.js";
import { payloadHash } from "../integrity.js";
import { recordAudit } from "./audit.js";
import type { ApproverRole, RiskClass } from "./policy.js";

export type BusinessRole = "owner" | "admin" | "member";
export type ApprovalStatus = "pending" | "approved" | "rejected" | "expired" | "superseded";

export interface ApprovalRequest {
  id: string;
  business_id: string;
  objective_id: string | null;
  task_id: string | null;
  action_type: string;
  risk_class: RiskClass;
  required_role: ApproverRole;
  summary: string;
  payload: unknown;
  payload_hash: string;
  status: ApprovalStatus;
  requested_by_agent: string | null;
  decided_by: string | null;
  decided_at: string | null;
  decision_note: string | null;
  expires_at: string;
  created_at: string;
}

export interface NewApproval {
  businessId: string;
  objectiveId?: string | null;
  taskId?: string | null;
  actionType: string;
  riskClass: RiskClass;
  requiredRole: ApproverRole;
  summary: string;
  payload: unknown;
  requestedByAgent?: string | null;
}

/** Creates a pending approval bound to the exact payload by its hash. */
export async function createApprovalRequest(
  db: Queryable,
  input: NewApproval,
): Promise<ApprovalRequest> {
  const { rows } = await db.query<ApprovalRequest>(
    `insert into public.approval_requests
       (business_id, objective_id, task_id, action_type, risk_class, required_role,
        summary, payload, payload_hash, requested_by_agent)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     returning *`,
    [
      input.businessId,
      input.objectiveId ?? null,
      input.taskId ?? null,
      input.actionType,
      input.riskClass,
      input.requiredRole,
      input.summary.slice(0, 2000),
      JSON.stringify(input.payload),
      payloadHash(input.payload),
      input.requestedByAgent ?? null,
    ],
  );
  const approval = rows[0];
  await recordAudit(db, {
    businessId: input.businessId,
    actorType: input.requestedByAgent ? "agent" : "system",
    actorId: input.requestedByAgent ?? null,
    action: "approval.requested",
    targetType: "approval_request",
    targetId: approval.id,
    objectiveId: approval.objective_id,
    taskId: approval.task_id,
    approvalId: approval.id,
    metadata: { actionType: input.actionType, riskClass: input.riskClass },
  });
  return approval;
}

export function canApprove(role: BusinessRole, required: ApproverRole): boolean {
  if (required === "owner") return role === "owner";
  return role === "owner" || role === "admin";
}

export interface ApprovalDecision {
  businessId: string;
  approvalId: string;
  userId: string;
  userRole: BusinessRole;
  decision: "approved" | "rejected";
  note?: string | null;
  ip?: string | null;
}

/**
 * Records a human decision. Runs in a transaction with the row locked, so two people
 * cannot decide the same request. Scoped to the caller's business: another business's
 * approval is reported as not found.
 */
export async function decideApproval(
  db: pg.Pool,
  input: ApprovalDecision,
): Promise<ApprovalRequest> {
  return withTransaction(db, async (client) => {
    const { rows } = await client.query<ApprovalRequest & { expired: boolean }>(
      `select *, expires_at < now() as expired from public.approval_requests
       where business_id = $1 and id = $2 for update`,
      [input.businessId, input.approvalId],
    );
    const current = rows[0];
    if (!current) throw new EngineError("Approval request not found.", "not_found");
    if (!canApprove(input.userRole, current.required_role)) {
      throw new EngineError(
        current.required_role === "owner"
          ? "Only the business owner can decide this request."
          : "Only owners and admins can decide approval requests.",
        "forbidden",
      );
    }
    if (current.status !== "pending") {
      throw new EngineError(`This request is already ${current.status}.`, "conflict");
    }
    if (current.expired) {
      await client.query(
        `update public.approval_requests set status = 'expired' where business_id = $1 and id = $2`,
        [input.businessId, input.approvalId],
      );
      throw new EngineError("This request has expired.", "conflict");
    }

    const { rows: updated } = await client.query<ApprovalRequest>(
      `update public.approval_requests
          set status = $3, decided_by = $4, decided_at = now(), decision_note = $5
        where business_id = $1 and id = $2
        returning *`,
      [
        input.businessId,
        input.approvalId,
        input.decision,
        input.userId,
        input.note?.slice(0, 2000) ?? null,
      ],
    );
    await recordAudit(client, {
      businessId: input.businessId,
      actorType: "user",
      actorId: input.userId,
      action: `approval.${input.decision}`,
      targetType: "approval_request",
      targetId: input.approvalId,
      objectiveId: current.objective_id,
      taskId: current.task_id,
      approvalId: input.approvalId,
      ip: input.ip ?? null,
      metadata: { role: input.userRole, note: input.note ?? null },
    });
    return updated[0];
  });
}

/**
 * Called by any executor immediately before acting on an approval. Refuses unless the
 * request is approved and the content about to be used hashes to the approved hash.
 */
export async function assertApprovedPayload(
  db: Queryable,
  businessId: string,
  approvalId: string,
  payload: unknown,
): Promise<ApprovalRequest> {
  const { rows } = await db.query<ApprovalRequest>(
    `select * from public.approval_requests where business_id = $1 and id = $2`,
    [businessId, approvalId],
  );
  const approval = rows[0];
  if (!approval) throw new EngineError("Approval request not found.", "not_found");
  if (approval.status !== "approved") {
    throw new EngineError(`Approval is ${approval.status}, not approved.`, "approval_mismatch");
  }
  if (approval.payload_hash !== payloadHash(payload)) {
    throw new EngineError("Content differs from what was approved.", "approval_mismatch");
  }
  return approval;
}
