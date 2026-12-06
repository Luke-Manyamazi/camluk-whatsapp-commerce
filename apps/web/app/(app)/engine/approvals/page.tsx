"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import ApprovalCard from "@/components/engine/ApprovalCard";
import { apiFetch } from "@/lib/api";
import { useActiveRole, type Approval } from "@/lib/engine";
import { errorMessage } from "@/lib/query";

const FILTERS = ["pending", "approved", "rejected", "all"] as const;

export default function ApprovalsPage() {
  const role = useActiveRole();
  const [status, setStatus] = useState<(typeof FILTERS)[number]>("pending");
  const approvals = useQuery({
    queryKey: ["engine", "approvals", status],
    queryFn: () => apiFetch<{ approvals: Approval[] }>(`/api/engine/approvals?status=${status}`),
    refetchInterval: status === "pending" ? 10_000 : false,
  });

  return (
    <div>
      <div>
        <section className="min-w-0">
          <header className="px-4 pt-6 md:px-8 md:pt-8">
            <h1 className="text-2xl font-bold text-fg md:text-[28px]">Approvals</h1>
            <p className="mt-1 text-sm text-fg-muted">
              Everything the engine wants to do outside your business waits here for a decision.
            </p>
          </header>
          <div className="space-y-6 p-4 md:p-8">
            <div className="flex gap-2">
              {FILTERS.map((filter) => (
                <button
                  key={filter}
                  onClick={() => setStatus(filter)}
                  className={`rounded-lg px-3 py-1.5 text-sm capitalize ${
                    status === filter
                      ? "bg-brand text-brand-fg"
                      : "border border-line-strong text-fg-soft hover:bg-surface-2"
                  }`}
                >
                  {filter}
                </button>
              ))}
            </div>
            {approvals.isPending ? (
              <p className="text-sm text-fg-muted">Loading…</p>
            ) : approvals.isError ? (
              <p className="text-sm text-danger">
                {errorMessage(approvals.error, "Unable to load approvals.")}
              </p>
            ) : approvals.data.approvals.length === 0 ? (
              <p className="rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)] p-6 text-sm text-fg-muted">
                {status === "pending" ? "Nothing is waiting for approval." : "No requests."}
              </p>
            ) : (
              approvals.data.approvals.map((approval) => (
                <ApprovalCard key={approval.id} approval={approval} role={role} showObjectiveLink />
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
