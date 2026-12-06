"use client";

import Link from "next/link";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import StatusBadge from "@/components/engine/StatusBadge";
import { apiFetch } from "@/lib/api";
import { ACTIVE_STATUSES, formatDateTime, type ObjectiveSummary } from "@/lib/engine";
import { errorMessage } from "@/lib/query";

const EXAMPLE =
  "Find businesses in Zimbabwe that may need Camluk's AI automation and business software services. Research their websites, qualify them, identify the best Camluk offering, prepare personalised pitches and show me the proposed campaign for approval.";

export default function EnginePage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [text, setText] = useState("");

  const objectives = useQuery({
    queryKey: ["engine", "objectives"],
    queryFn: () => apiFetch<{ objectives: ObjectiveSummary[] }>("/api/engine/objectives"),
    // Keep the list live while any objective is still being worked on.
    refetchInterval: (query) =>
      query.state.data?.objectives.some((objective) => ACTIVE_STATUSES.includes(objective.status))
        ? 4000
        : false,
  });

  const submit = useMutation({
    mutationFn: () =>
      apiFetch<{ objective: { id: string } }>("/api/engine/objectives", {
        method: "POST",
        body: JSON.stringify({ text: text.trim() }),
      }),
    onSuccess: async (data) => {
      setText("");
      await queryClient.invalidateQueries({ queryKey: ["engine"] });
      router.push(`/engine/objectives/${data.objective.id}`);
    },
  });

  const list = objectives.data?.objectives ?? [];

  return (
    <div>
      <div>
        <section className="flex-1">
          <header className="px-4 pt-6 md:px-8 md:pt-8">
            <h1 className="text-2xl font-semibold">AI Engine</h1>
            <p className="mt-1 text-sm text-fg-muted">
              Give the engine an objective. Specialist agents do the research and preparation;
              nothing goes out without your approval.
            </p>
          </header>

          <div className="space-y-8 p-4 md:p-8">
            <form
              onSubmit={(event) => {
                event.preventDefault();
                submit.mutate();
              }}
              className="rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)] p-5"
            >
              <label htmlFor="objective" className="text-sm font-medium">
                New objective
              </label>
              <textarea
                id="objective"
                value={text}
                onChange={(event) => setText(event.target.value)}
                rows={4}
                maxLength={4000}
                placeholder={EXAMPLE}
                className="mt-2 w-full rounded-lg border border-line-strong bg-bg px-3 py-2.5 text-sm outline-none focus:border-brand"
              />
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <button
                  type="submit"
                  disabled={submit.isPending || text.trim().length < 10}
                  className="rounded-lg bg-brand px-4 py-2 text-sm font-medium text-brand-fg hover:bg-brand-hover disabled:opacity-50"
                >
                  {submit.isPending ? "Starting…" : "Start objective"}
                </button>
                <button
                  type="button"
                  onClick={() => setText(EXAMPLE)}
                  className="text-sm text-fg-muted hover:text-fg"
                >
                  Use the growth example
                </button>
                {submit.error && (
                  <p className="text-sm text-danger">
                    {errorMessage(submit.error, "Unable to start the objective.")}
                  </p>
                )}
              </div>
            </form>

            <section className="overflow-hidden rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)]">
              <div className="border-b border-line p-5">
                <h2 className="font-semibold">Objectives</h2>
              </div>
              {objectives.isPending ? (
                <p className="p-6 text-sm text-fg-muted">Loading objectives…</p>
              ) : objectives.isError ? (
                <p className="p-6 text-sm text-danger">
                  {errorMessage(objectives.error, "Unable to load objectives.")}
                </p>
              ) : list.length === 0 ? (
                <p className="p-6 text-sm text-fg-muted">No objectives yet. Start one above.</p>
              ) : (
                <ul className="divide-y divide-line">
                  {list.map((objective) => (
                    <li key={objective.id}>
                      <Link
                        href={`/engine/objectives/${objective.id}`}
                        className="flex flex-wrap items-center justify-between gap-4 p-5 hover:bg-surface-2/50"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="line-clamp-2 text-sm">{objective.text}</p>
                          <p className="mt-1 text-xs text-fg-subtle">
                            {formatDateTime(objective.created_at)} · {objective.tasks_succeeded}/
                            {objective.tasks_total} steps done
                            {objective.approvals_pending > 0 &&
                              ` · ${objective.approvals_pending} waiting for approval`}
                          </p>
                        </div>
                        <StatusBadge status={objective.status} />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </section>
      </div>
    </div>
  );
}
