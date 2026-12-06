"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import Sidebar from "@/components/Sidebar";
import ProspectTable from "@/components/engine/ProspectTable";
import { apiFetch } from "@/lib/api";
import type { ProspectSummary } from "@/lib/engine";
import { errorMessage } from "@/lib/query";

const FILTERS = ["", "candidate", "researched", "qualified", "disqualified"] as const;

export default function ProspectsPage() {
  const [status, setStatus] = useState<(typeof FILTERS)[number]>("");
  const prospects = useQuery({
    queryKey: ["engine", "prospects", status],
    queryFn: () =>
      apiFetch<{ prospects: ProspectSummary[] }>(
        `/api/engine/prospects${status ? `?status=${status}` : ""}`,
      ),
  });

  return (
    <main className="min-h-screen bg-slate-950 text-white">
      <div className="flex min-h-screen">
        <Sidebar />
        <section className="min-w-0 flex-1">
          <header className="border-b border-slate-800 px-6 py-5 md:px-10">
            <h1 className="text-2xl font-semibold">Prospects</h1>
            <p className="mt-1 text-sm text-slate-400">
              Businesses the engine has found and researched. Everything it knows links back to the
              public page it came from.
            </p>
          </header>
          <div className="space-y-6 p-6 md:p-10">
            <div className="flex flex-wrap gap-2">
              {FILTERS.map((filter) => (
                <button
                  key={filter || "all"}
                  onClick={() => setStatus(filter)}
                  className={`rounded-lg px-3 py-1.5 text-sm capitalize ${
                    status === filter
                      ? "bg-white text-slate-950"
                      : "border border-slate-700 text-slate-300 hover:bg-slate-800"
                  }`}
                >
                  {filter || "all"}
                </button>
              ))}
            </div>
            <section className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900">
              {prospects.isPending ? (
                <p className="p-6 text-sm text-slate-400">Loading…</p>
              ) : prospects.isError ? (
                <p className="p-6 text-sm text-red-300">
                  {errorMessage(prospects.error, "Unable to load prospects.")}
                </p>
              ) : (
                <ProspectTable prospects={prospects.data.prospects} />
              )}
            </section>
          </div>
        </section>
      </div>
    </main>
  );
}
