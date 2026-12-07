"use client";

import Link from "next/link";
import { use, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import ApprovalCard from "@/components/engine/ApprovalCard";
import ObjectiveActions from "@/components/engine/ObjectiveActions";
import ProspectTable from "@/components/engine/ProspectTable";
import StatusBadge from "@/components/engine/StatusBadge";
import { apiFetch } from "@/lib/api";
import {
  ACTIVE_STATUSES,
  AGENT_NAMES,
  formatDateTime,
  useActiveRole,
  type Approval,
  type EngineTask,
  type ObjectiveAction,
  type ObjectiveStatus,
  type ProspectSummary,
  type TaskEvent,
} from "@/lib/engine";
import { errorMessage } from "@/lib/query";

type Detail = {
  objective: {
    id: string;
    text: string;
    status: ObjectiveStatus;
    error: string | null;
    result_summary: string | null;
    created_at: string;
    completed_at: string | null;
    actions?: ObjectiveAction[];
  };
  tasks: EngineTask[];
  approvals: Approval[];
};

function describeEvent(event: TaskEvent): string {
  const p = event.payload;
  switch (event.type) {
    case "status_change":
      return `Status → ${String(p.status)}`;
    case "model_call":
      return `Model call (${String(p.provider)}, step ${String(p.step)})`;
    case "tool_call":
      return `Called ${String(p.tool)}`;
    case "policy_decision":
      return `Policy: ${String(p.decision)} (${String(p.reason).replace(/_/g, " ")})`;
    case "tool_result":
      return `Result from ${String(p.tool)}`;
    case "delegation":
      return `Created ${String(p.tasksCreated)} research task(s)`;
    case "approval":
      return `Approval requested for ${String(p.tool)}`;
    case "error":
      return `Error: ${String(p.message ?? p.tool ?? "")}`;
    default:
      return event.type.replace(/_/g, " ");
  }
}

function TaskTimeline({ taskId }: { taskId: string }) {
  const events = useQuery({
    queryKey: ["engine", "task-events", taskId],
    queryFn: () => apiFetch<{ events: TaskEvent[] }>(`/api/engine/tasks/${taskId}/events`),
  });
  if (events.isPending) return <p className="text-xs text-fg-subtle">Loading timeline…</p>;
  if (events.isError) return <p className="text-xs text-danger">Unable to load the timeline.</p>;
  return (
    <ol className="space-y-2 border-l border-line pl-4">
      {events.data.events.map((event) => (
        <li key={event.id} className="text-xs">
          <span className="text-fg-subtle">{formatDateTime(event.created_at)}</span>{" "}
          <span className="text-fg-soft">{describeEvent(event)}</span>
          {"report" in event.payload && (
            <pre className="mt-1 whitespace-pre-wrap rounded bg-bg p-2 text-fg-soft">
              {JSON.stringify(event.payload.report, null, 2)}
            </pre>
          )}
        </li>
      ))}
    </ol>
  );
}

export default function ObjectivePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const role = useActiveRole();
  const [openTask, setOpenTask] = useState<string | null>(null);
  const prospects = useQuery({
    queryKey: ["engine", "objective-prospects", id],
    queryFn: () =>
      apiFetch<{ prospects: ProspectSummary[] }>(`/api/engine/prospects?objectiveId=${id}`),
    refetchInterval: 5000,
  });
  const detail = useQuery({
    queryKey: ["engine", "objective", id],
    queryFn: () => apiFetch<Detail>(`/api/engine/objectives/${id}`),
    refetchInterval: (query) =>
      query.state.data && ACTIVE_STATUSES.includes(query.state.data.objective.status)
        ? 3000
        : false,
  });

  return (
    <div>
      <div>
        <section className="min-w-0">
          <header className="px-4 pt-6 md:px-8 md:pt-8">
            <Link href="/engine" className="text-sm text-fg-muted hover:text-fg">
              ← All objectives
            </Link>
            <h1 className="mt-2 text-2xl font-semibold">Objective</h1>
          </header>

          <div className="space-y-8 p-4 md:p-8">
            {detail.isPending ? (
              <p className="text-sm text-fg-muted">Loading…</p>
            ) : detail.isError ? (
              <p className="text-sm text-danger">
                {errorMessage(detail.error, "Unable to load this objective.")}
              </p>
            ) : (
              <>
                <section className="rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)] p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <p className="max-w-3xl text-sm leading-6">{detail.data.objective.text}</p>
                    <StatusBadge status={detail.data.objective.status} />
                  </div>
                  <p className="mt-3 text-xs text-fg-subtle">
                    Started {formatDateTime(detail.data.objective.created_at)}
                    {detail.data.objective.completed_at &&
                      ` · Finished ${formatDateTime(detail.data.objective.completed_at)}`}
                  </p>
                  {detail.data.objective.result_summary && (
                    <p className="mt-3 rounded-lg border border-line bg-bg/60 p-3 text-sm leading-6 text-fg-soft">
                      {detail.data.objective.result_summary}
                    </p>
                  )}
                  {detail.data.objective.error && (
                    <p className="mt-3 text-sm text-danger">{detail.data.objective.error}</p>
                  )}
                  <ObjectiveActions
                    key={`${detail.data.objective.id}:${detail.data.objective.status}`}
                    objective={detail.data.objective}
                  />
                </section>

                {detail.data.approvals.length > 0 && (
                  <section className="space-y-4">
                    <h2 className="font-semibold">Approvals</h2>
                    {detail.data.approvals.map((approval) => (
                      <ApprovalCard key={approval.id} approval={approval} role={role} />
                    ))}
                  </section>
                )}

                {(prospects.data?.prospects.length ?? 0) > 0 && (
                  <section className="overflow-hidden rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)]">
                    <h2 className="border-b border-line p-5 font-semibold">
                      Prospects found ({prospects.data!.prospects.length})
                    </h2>
                    <ProspectTable prospects={prospects.data!.prospects} />
                  </section>
                )}

                <section className="space-y-3">
                  <h2 className="font-semibold">Steps</h2>
                  {detail.data.tasks.map((task, index) => (
                    <article
                      key={task.id}
                      className="rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)] p-5"
                    >
                      <button
                        onClick={() => setOpenTask(openTask === task.id ? null : task.id)}
                        className="flex w-full flex-wrap items-center justify-between gap-3 text-left"
                      >
                        <div>
                          <p className="text-xs text-fg-subtle">
                            Step {index + 1} · {AGENT_NAMES[task.agent_key] ?? task.agent_key}
                          </p>
                          <p className="mt-1 font-medium">{task.title}</p>
                        </div>
                        <div className="flex items-center gap-3 text-xs text-fg-subtle">
                          {task.cost_tokens > 0 && <span>{task.cost_tokens} tokens</span>}
                          {task.attempts > 1 && (
                            <span>
                              attempt {task.attempts}/{task.max_attempts}
                            </span>
                          )}
                          <StatusBadge status={task.status} />
                        </div>
                      </button>
                      {task.output?.text && (
                        <p className="mt-3 text-sm text-fg-soft">{task.output.text}</p>
                      )}
                      {task.error && <p className="mt-3 text-sm text-danger">{task.error}</p>}
                      {openTask === task.id && (
                        <div className="mt-4">
                          <TaskTimeline taskId={task.id} />
                        </div>
                      )}
                    </article>
                  ))}
                </section>
              </>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
