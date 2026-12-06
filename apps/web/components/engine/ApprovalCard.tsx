"use client";

import Link from "next/link";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";
import { AGENT_NAMES, canApprove, formatDateTime, type Approval } from "@/lib/engine";
import { errorMessage } from "@/lib/query";
import CampaignPreview, { isCampaignPayload } from "./CampaignPreview";
import StatusBadge from "./StatusBadge";

/**
 * One approval request. Shows exactly what will be approved (the payload is bound to
 * this content by hash on the server). Decision buttons appear only for roles that may
 * decide; the API enforces the same rule.
 */
export default function ApprovalCard({
  approval,
  role,
  showObjectiveLink = false,
}: {
  approval: Approval;
  role: string | null;
  showObjectiveLink?: boolean;
}) {
  const queryClient = useQueryClient();
  const [note, setNote] = useState("");
  const decide = useMutation({
    mutationFn: (decision: "approved" | "rejected") =>
      apiFetch(`/api/engine/approvals/${approval.id}/decision`, {
        method: "POST",
        body: JSON.stringify({ decision, ...(note.trim() ? { note: note.trim() } : {}) }),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["engine"] }),
  });
  const allowed = canApprove(role, approval.required_role);

  return (
    <article className="rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)] p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-wide text-fg-subtle">
            {approval.action_type.replace(/_/g, " ")} ·{" "}
            {AGENT_NAMES[approval.requested_by_agent ?? ""] ?? "System"} ·{" "}
            {formatDateTime(approval.created_at)}
          </p>
          <h3 className="mt-1 font-semibold">{approval.summary}</h3>
          {showObjectiveLink && approval.objective_id && (
            <Link
              href={`/engine/objectives/${approval.objective_id}`}
              className="mt-1 block text-sm text-info hover:underline"
            >
              {approval.objective_text ?? "View objective"}
            </Link>
          )}
        </div>
        <StatusBadge status={approval.status} />
      </div>

      {isCampaignPayload(approval.payload) ? (
        <details
          open={approval.status === "pending"}
          className="mt-4 rounded-lg border border-line bg-surface/40"
        >
          <summary className="cursor-pointer px-4 py-2 text-sm text-fg-soft">
            Exactly what you are approving
          </summary>
          <div className="px-4 pb-4">
            <CampaignPreview payload={approval.payload} />
          </div>
        </details>
      ) : (
        <details className="mt-4 rounded-lg border border-line bg-bg">
          <summary className="cursor-pointer px-4 py-2 text-sm text-fg-soft">
            Exactly what you are approving
          </summary>
          <pre className="max-h-80 overflow-auto px-4 pb-4 text-xs text-fg-soft">
            {JSON.stringify(approval.payload, null, 2)}
          </pre>
        </details>
      )}

      {approval.status === "pending" &&
        (allowed ? (
          <div className="mt-4 space-y-3">
            <input
              value={note}
              onChange={(event) => setNote(event.target.value)}
              maxLength={2000}
              placeholder="Optional note"
              className="w-full rounded-xl border border-line-strong bg-surface px-3 py-2 text-sm outline-none transition focus:border-brand focus:ring-4 focus:ring-brand/15"
            />
            <div className="flex gap-3">
              <button
                onClick={() => decide.mutate("approved")}
                disabled={decide.isPending}
                className="rounded-lg bg-emerald-500 px-4 py-2 text-sm font-medium text-brand-fg hover:bg-emerald-400 disabled:opacity-50"
              >
                Approve
              </button>
              <button
                onClick={() => decide.mutate("rejected")}
                disabled={decide.isPending}
                className="rounded-lg border border-line-strong px-4 py-2 text-sm text-fg-soft hover:bg-surface-2 disabled:opacity-50"
              >
                Reject
              </button>
            </div>
            {decide.error && (
              <p className="text-sm text-danger">
                {errorMessage(decide.error, "Unable to record the decision.")}
              </p>
            )}
          </div>
        ) : (
          <p className="mt-4 text-sm text-fg-muted">
            Waiting for{" "}
            {approval.required_role === "owner" ? "the business owner" : "an owner or admin"} to
            decide.
          </p>
        ))}

      {approval.decided_at && (
        <p className="mt-3 text-sm text-fg-muted">
          Decided {formatDateTime(approval.decided_at)}
          {approval.decision_note ? ` — “${approval.decision_note}”` : ""}
        </p>
      )}
    </article>
  );
}
