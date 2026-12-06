"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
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
    <div>
      <div>
        <section className="min-w-0">
          <header className="px-4 pt-6 md:px-8 md:pt-8">
            <h1 className="text-2xl font-bold text-fg md:text-[28px]">Prospects</h1>
            <p className="mt-1 text-sm text-fg-muted">
              Businesses the engine has found and researched. Everything it knows links back to the
              public page it came from.
            </p>
          </header>
          <div className="space-y-6 p-4 md:p-8">
            <div className="flex flex-wrap gap-2">
              {FILTERS.map((filter) => (
                <button
                  key={filter || "all"}
                  onClick={() => setStatus(filter)}
                  className={`rounded-lg px-3 py-1.5 text-sm capitalize ${
                    status === filter
                      ? "bg-brand text-brand-fg"
                      : "border border-line-strong text-fg-soft hover:bg-surface-2"
                  }`}
                >
                  {filter || "all"}
                </button>
              ))}
            </div>
            <section className="overflow-hidden rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)]">
              {prospects.isPending ? (
                <p className="p-6 text-sm text-fg-muted">Loading…</p>
              ) : prospects.isError ? (
                <p className="p-6 text-sm text-danger">
                  {errorMessage(prospects.error, "Unable to load prospects.")}
                </p>
              ) : (
                <ProspectTable prospects={prospects.data.prospects} />
              )}
            </section>
          </div>
        </section>
      </div>
    </div>
  );
}
