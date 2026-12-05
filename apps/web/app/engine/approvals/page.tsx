"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import Sidebar from "@/components/Sidebar";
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
    <main className="min-h-screen bg-slate-950 text-white">
      <div className="flex min-h-screen">
        <Sidebar />
        <section className="min-w-0 flex-1">
          <header className="border-b border-slate-800 px-6 py-5 md:px-10">
            <h1 className="text-2xl font-semibold">Approvals</h1>
            <p className="mt-1 text-sm text-slate-400">
              Everything the engine wants to do outside your business waits here for a decision.
            </p>
          </header>
          <div className="space-y-6 p-6 md:p-10">
            <div className="flex gap-2">
              {FILTERS.map((filter) => (
                <button
                  key={filter}
                  onClick={() => setStatus(filter)}
                  className={`rounded-lg px-3 py-1.5 text-sm capitalize ${
                    status === filter
                      ? "bg-white text-slate-950"
                      : "border border-slate-700 text-slate-300 hover:bg-slate-800"
                  }`}
                >
                  {filter}
                </button>
              ))}
            </div>
            {approvals.isPending ? (
              <p className="text-sm text-slate-400">Loading…</p>
            ) : approvals.isError ? (
              <p className="text-sm text-red-300">
                {errorMessage(approvals.error, "Unable to load approvals.")}
              </p>
            ) : approvals.data.approvals.length === 0 ? (
              <p className="rounded-xl border border-slate-800 bg-slate-900 p-6 text-sm text-slate-400">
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
    </main>
  );
}
