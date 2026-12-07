"use client";

import Link from "next/link";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { motion } from "motion/react";
import { ArrowRight, Bot, Clock, ShieldCheck, Sparkles, Wand2 } from "lucide-react";
import StatusBadge from "@/components/engine/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError, apiFetch } from "@/lib/api";
import { cn } from "@/lib/cn";
import { ACTIVE_STATUSES, formatDateTime, type ObjectiveSummary } from "@/lib/engine";
import { errorMessage } from "@/lib/query";

const EXAMPLES = [
  "Find logistics companies in Johannesburg that could use AI automation",
  "Find private schools in Harare that take enquiries by phone or WhatsApp",
  "Find hardware stores in Bulawayo without online ordering",
  "Find guest lodges in Victoria Falls that could use a WhatsApp booking assistant",
];

const AGENTS = ["Researcher", "Qualifier", "Matcher", "Copywriter", "Outreach"];

function Progress({ objective }: { objective: ObjectiveSummary }) {
  const pct = objective.tasks_total ? (objective.tasks_succeeded / objective.tasks_total) * 100 : 0;
  const running = ACTIVE_STATUSES.includes(objective.status);
  return (
    <div className="mt-3 flex items-center gap-3">
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2">
        <motion.div
          initial={{ width: 0 }}
          animate={{ width: `${pct}%` }}
          transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
          className={cn(
            "h-full rounded-full",
            running ? "bg-gradient-brand animate-pulse" : "bg-gradient-brand",
          )}
        />
      </div>
      <span className="shrink-0 text-xs font-medium text-fg-subtle">
        {objective.tasks_succeeded}/{objective.tasks_total} steps
      </span>
    </div>
  );
}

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
  const existingId =
    submit.error instanceof ApiError &&
    submit.error.status === 409 &&
    typeof submit.error.data === "object" &&
    submit.error.data !== null &&
    "existingObjectiveId" in submit.error.data
      ? String(submit.error.data.existingObjectiveId)
      : null;
  const ready = text.trim().length >= 10;

  return (
    <div className="space-y-8 p-4 md:p-8">
      <PageHeader
        eyebrow="AI Business Engine"
        title="What should we grow next?"
        description="Describe who you want to sell to. Specialist agents find, research, qualify and pitch them — nothing goes out without your approval."
      />

      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (ready) submit.mutate();
        }}
        className="group relative rounded-3xl bg-gradient-to-br from-brand/40 via-line to-line p-px shadow-[var(--shadow-card)] focus-within:from-brand focus-within:shadow-[var(--shadow-glow)]"
      >
        <div className="relative overflow-hidden rounded-[23px] bg-surface p-5 md:p-6">
          <div className="bg-gradient-brand pointer-events-none absolute -right-24 -top-24 size-64 rounded-full opacity-10 blur-3xl" />
          <div className="relative flex items-center gap-2 text-sm font-semibold text-fg">
            <span className="bg-gradient-brand flex size-8 items-center justify-center rounded-xl text-brand-fg">
              <Wand2 className="size-4" />
            </span>
            New objective
          </div>
          <textarea
            id="objective"
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if ((event.metaKey || event.ctrlKey) && event.key === "Enter" && ready)
                submit.mutate();
            }}
            rows={3}
            maxLength={4000}
            placeholder="e.g. Find building contractors in Harare who order materials by phone or WhatsApp"
            className="relative mt-4 w-full resize-none bg-transparent text-lg leading-relaxed text-fg outline-none placeholder:text-fg-subtle"
          />
          <div className="relative mt-2 flex flex-wrap gap-2">
            {EXAMPLES.map((example) => (
              <button
                key={example}
                type="button"
                onClick={() => setText(example)}
                className="rounded-full border border-line bg-surface-2/70 px-3 py-1.5 text-xs font-medium text-fg-muted transition hover:border-brand/40 hover:bg-brand-soft hover:text-fg"
              >
                {example}
              </button>
            ))}
          </div>
          <div className="relative mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
            <div className="flex items-center gap-1.5 text-xs text-fg-subtle">
              <ShieldCheck className="size-4 text-success" /> You approve every campaign before
              anything is sent
            </div>
            <div className="flex items-center gap-3">
              {submit.error && (
                <p className="text-sm text-danger">
                  {errorMessage(submit.error, "Unable to start the objective.")}
                  {existingId && (
                    <>
                      {" "}
                      <Link
                        href={`/engine/objectives/${existingId}`}
                        className="font-semibold underline"
                      >
                        Open it
                      </Link>
                    </>
                  )}
                </p>
              )}
              <kbd className="hidden text-[11px] text-fg-subtle sm:inline">⌘ Enter</kbd>
              <Button type="submit" disabled={submit.isPending || !ready}>
                {submit.isPending ? (
                  "Starting…"
                ) : (
                  <>
                    Start objective <ArrowRight className="size-4" />
                  </>
                )}
              </Button>
            </div>
          </div>
        </div>
      </form>

      <div className="flex flex-wrap items-center gap-2 text-xs text-fg-subtle">
        <Bot className="size-4" /> Your team:
        {AGENTS.map((agent, i) => (
          <span key={agent} className="flex items-center gap-2">
            <span className="rounded-full border border-line bg-surface px-2.5 py-1 font-medium text-fg-muted">
              {agent}
            </span>
            {i < AGENTS.length - 1 && <ArrowRight className="size-3" />}
          </span>
        ))}
      </div>

      <section className="space-y-3">
        <div className="flex items-end justify-between">
          <h2 className="text-lg font-semibold text-fg">Objectives</h2>
          <span className="text-xs text-fg-subtle">{list.length} total</span>
        </div>
        {objectives.isPending ? (
          <div className="grid gap-3 md:grid-cols-2">
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="h-32 rounded-2xl" />
            ))}
          </div>
        ) : objectives.isError ? (
          <Card className="p-5 text-sm text-danger">
            {errorMessage(objectives.error, "Unable to load objectives.")}
          </Card>
        ) : list.length === 0 ? (
          <EmptyState
            icon={Sparkles}
            title="No objectives yet"
            description="Pick an example above or describe your ideal customer to start your first run."
          />
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {list.map((objective, i) => (
              <motion.div
                key={objective.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.05 }}
              >
                <Link
                  href={`/engine/objectives/${objective.id}`}
                  className="group block h-full rounded-2xl border border-line bg-surface p-5 shadow-[var(--shadow-card)] transition hover:-translate-y-0.5 hover:border-brand/30 hover:shadow-[var(--shadow-lift)]"
                >
                  <div className="flex items-start justify-between gap-3">
                    <p className="line-clamp-2 font-medium text-fg">{objective.text}</p>
                    <StatusBadge status={objective.status} />
                  </div>
                  <Progress objective={objective} />
                  <div className="mt-3 flex items-center justify-between text-xs text-fg-subtle">
                    <span className="flex items-center gap-1.5">
                      <Clock className="size-3.5" /> {formatDateTime(objective.created_at)}
                    </span>
                    {objective.approvals_pending > 0 ? (
                      <span className="flex items-center gap-1 font-semibold text-brand-ink">
                        <ShieldCheck className="size-3.5" /> {objective.approvals_pending} to
                        approve
                      </span>
                    ) : (
                      <ArrowRight className="size-4 opacity-0 transition group-hover:translate-x-0.5 group-hover:opacity-100" />
                    )}
                  </div>
                </Link>
              </motion.div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
