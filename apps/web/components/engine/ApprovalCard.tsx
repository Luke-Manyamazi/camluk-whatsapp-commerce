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
    <article className="rounded-xl border border-slate-800 bg-slate-900 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-wide text-slate-500">
            {approval.action_type.replace(/_/g, " ")} ·{" "}
            {AGENT_NAMES[approval.requested_by_agent ?? ""] ?? "System"} ·{" "}
            {formatDateTime(approval.created_at)}
          </p>
          <h3 className="mt-1 font-semibold">{approval.summary}</h3>
          {showObjectiveLink && approval.objective_id && (
            <Link
              href={`/engine/objectives/${approval.objective_id}`}
              className="mt-1 block text-sm text-blue-300 hover:underline"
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
          className="mt-4 rounded-lg border border-slate-800 bg-slate-900/40"
        >
          <summary className="cursor-pointer px-4 py-2 text-sm text-slate-300">
            Exactly what you are approving
          </summary>
          <div className="px-4 pb-4">
            <CampaignPreview payload={approval.payload} />
          </div>
        </details>
      ) : (
        <details className="mt-4 rounded-lg border border-slate-800 bg-slate-950">
          <summary className="cursor-pointer px-4 py-2 text-sm text-slate-300">
            Exactly what you are approving
          </summary>
          <pre className="max-h-80 overflow-auto px-4 pb-4 text-xs text-slate-300">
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
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm outline-none focus:border-slate-500"
            />
            <div className="flex gap-3">
              <button
                onClick={() => decide.mutate("approved")}
                disabled={decide.isPending}
                className="rounded-lg bg-emerald-500 px-4 py-2 text-sm font-medium text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
              >
                Approve
              </button>
              <button
                onClick={() => decide.mutate("rejected")}
                disabled={decide.isPending}
                className="rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-200 hover:bg-slate-800 disabled:opacity-50"
              >
                Reject
              </button>
            </div>
            {decide.error && (
              <p className="text-sm text-red-300">
                {errorMessage(decide.error, "Unable to record the decision.")}
              </p>
            )}
          </div>
        ) : (
          <p className="mt-4 text-sm text-slate-400">
            Waiting for{" "}
            {approval.required_role === "owner" ? "the business owner" : "an owner or admin"} to
            decide.
          </p>
        ))}

      {approval.decided_at && (
        <p className="mt-3 text-sm text-slate-400">
          Decided {formatDateTime(approval.decided_at)}
          {approval.decision_note ? ` — “${approval.decision_note}”` : ""}
        </p>
      )}
    </article>
  );
}
