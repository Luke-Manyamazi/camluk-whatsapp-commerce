"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import {
  Check,
  ChevronDown,
  History,
  Inbox,
  LayoutTemplate,
  MessageSquareText,
  Sparkles,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { errorMessage } from "@/lib/query";
import { Card, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  CHANGE_ACTION,
  REQUEST_STATUS,
  diffSnapshots,
  timeAgo,
  type ChangeRequest,
  type RuleChange,
} from "@/components/automation/governance";
import { cn } from "@/lib/cn";

/** Query keys under this prefix are refreshed whenever a rule changes. */
export const automationKey = (businessId: string, ...rest: string[]) => [
  "platform",
  "business",
  businessId,
  "automation",
  ...rest,
];

const textarea =
  "w-full rounded-xl border border-line-strong bg-bg px-3 py-2.5 text-sm text-fg outline-none transition placeholder:text-fg-subtle focus:border-brand focus:ring-4 focus:ring-brand/15";

// ---------------------------------------------------------------------------
// Change requests from the business

function RequestRow({ businessId, request }: { businessId: string; request: ChangeRequest }) {
  const queryClient = useQueryClient();
  const [note, setNote] = useState(request.resolution_note ?? "");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function setStatus(status: ChangeRequest["status"]) {
    setBusy(status);
    setError("");
    try {
      await apiFetch(`/api/platform/businesses/${businessId}/automation/requests/${request.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status, resolutionNote: note }),
      });
      await queryClient.invalidateQueries({ queryKey: automationKey(businessId, "requests") });
      void queryClient.invalidateQueries({ queryKey: ["platform", "automation-requests"] });
    } catch (err) {
      setError(errorMessage(err, "Unable to update the request."));
    } finally {
      setBusy(null);
    }
  }

  const resolved = request.status === "done" || request.status === "declined";
  return (
    <div className="p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Badge tone={REQUEST_STATUS[request.status].tone} dot>
            {REQUEST_STATUS[request.status].label}
          </Badge>
          <span className="text-xs text-fg-subtle">
            {request.requester_email ?? "Business user"} · {timeAgo(request.created_at)}
          </span>
        </div>
      </div>
      <p className="mt-2 whitespace-pre-line text-sm text-fg">{request.message}</p>
      {resolved ? (
        request.resolution_note && (
          <p className="mt-2 rounded-lg bg-surface-2 px-3 py-2 text-xs text-fg-muted">
            <span className="font-semibold text-fg-soft">Reply: </span>
            {request.resolution_note}
          </p>
        )
      ) : (
        <div className="mt-3 space-y-2">
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={2}
            maxLength={2000}
            className={textarea}
            placeholder="Reply to the business (shown on their Automation page)"
          />
          <div className="flex flex-wrap justify-end gap-2">
            {request.status === "open" && (
              <Button
                variant="outline"
                size="sm"
                disabled={busy !== null}
                onClick={() => setStatus("in_progress")}
              >
                {busy === "in_progress" ? "Saving…" : "Start"}
              </Button>
            )}
            <Button
              variant="ghost"
              size="sm"
              disabled={busy !== null}
              onClick={() => setStatus("declined")}
            >
              {busy === "declined" ? "Saving…" : "Decline"}
            </Button>
            <Button size="sm" disabled={busy !== null} onClick={() => setStatus("done")}>
              <Check className="size-3.5" /> {busy === "done" ? "Saving…" : "Mark done"}
            </Button>
          </div>
          {error && <p className="text-sm text-danger">{error}</p>}
        </div>
      )}
    </div>
  );
}

export function ChangeRequestsPanel({ businessId }: { businessId: string }) {
  const [showResolved, setShowResolved] = useState(false);
  const query = useQuery({
    queryKey: automationKey(businessId, "requests"),
    queryFn: async () =>
      (
        await apiFetch<{ requests: ChangeRequest[] }>(
          `/api/platform/businesses/${businessId}/automation/requests`,
        )
      ).requests ?? [],
    retry: false,
  });
  const requests = query.data ?? [];
  const pending = requests.filter((r) => r.status === "open" || r.status === "in_progress");
  const resolved = requests.filter((r) => !pending.includes(r));
  if (query.isPending || query.isError || requests.length === 0) return null;

  return (
    <Card className={cn(pending.length > 0 && "ring-2 ring-warning/30")}>
      <CardHeader
        title={
          <span className="flex items-center gap-2">
            <Inbox className="size-4 text-warning" /> Change requests
            {pending.length > 0 && <Badge tone="warning">{pending.length} waiting</Badge>}
          </span>
        }
        description="Changes this business asked for from its Automation page."
      />
      <div className="divide-y divide-line">
        {pending.length === 0 && (
          <p className="p-5 text-sm text-fg-subtle">Nothing waiting. All requests are resolved.</p>
        )}
        {pending.map((request) => (
          <RequestRow key={request.id} businessId={businessId} request={request} />
        ))}
        {resolved.length > 0 && (
          <>
            <button
              type="button"
              onClick={() => setShowResolved((v) => !v)}
              className="flex w-full items-center justify-between px-5 py-3 text-sm text-fg-muted transition hover:bg-surface-2"
            >
              {resolved.length} resolved
              <ChevronDown
                className={cn("size-4 transition-transform", showResolved && "rotate-180")}
              />
            </button>
            {showResolved &&
              resolved.map((request) => (
                <RequestRow key={request.id} businessId={businessId} request={request} />
              ))}
          </>
        )}
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Templates

type Template = {
  key: string;
  name: string;
  description: string;
  keywords: string[];
  matchType?: string;
  actionType: string;
  priority: number;
  responseText: string | null;
  recommended: boolean;
  added: boolean;
};

export function TemplatesPanel({
  businessId,
  onApplied,
}: {
  businessId: string;
  onApplied: (count: number) => void;
}) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState("");
  const query = useQuery({
    queryKey: automationKey(businessId, "templates"),
    queryFn: () =>
      apiFetch<{ industry: string | null; templates: Template[] }>(
        `/api/platform/businesses/${businessId}/automation/templates`,
      ),
  });
  const templates = query.data?.templates ?? [];
  const available = templates.filter((t) => !t.added);
  const recommended = available.filter((t) => t.recommended);

  function toggle(key: string) {
    setSelected((current) =>
      current.includes(key) ? current.filter((k) => k !== key) : [...current, key],
    );
  }

  async function apply() {
    setApplying(true);
    setError("");
    try {
      const result = await apiFetch<{ rules: unknown[] }>(
        `/api/platform/businesses/${businessId}/automation/templates`,
        { method: "POST", body: JSON.stringify({ keys: selected }) },
      );
      setSelected([]);
      await queryClient.invalidateQueries({ queryKey: automationKey(businessId) });
      onApplied(result.rules.length);
    } catch (err) {
      setError(errorMessage(err, "Unable to add the templates."));
    } finally {
      setApplying(false);
    }
  }

  if (query.isPending) return <Skeleton className="h-24 rounded-[var(--radius-card)]" />;
  if (query.isError || available.length === 0) return null;

  return (
    <Card className="overflow-hidden">
      <button
        type="button"
        onClick={() => {
          if (!open && selected.length === 0) setSelected(recommended.map((t) => t.key));
          setOpen((v) => !v);
        }}
        className="flex w-full items-center gap-4 p-5 text-left transition hover:bg-surface-2/60"
      >
        <span className="bg-gradient-brand grid size-10 shrink-0 place-items-center rounded-xl text-brand-fg shadow-[var(--shadow-glow)]">
          <LayoutTemplate className="size-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold text-fg">Start from templates</span>
          <span className="block text-sm text-fg-muted">
            {recommended.length > 0
              ? `${recommended.length} recommended for ${query.data?.industry || "every business"}`
              : `${available.length} templates available`}
            {" · "}replies are filled in from the business profile
          </span>
        </span>
        <ChevronDown
          className={cn("size-5 text-fg-subtle transition-transform", open && "rotate-180")}
        />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden border-t border-line"
          >
            <div className="grid gap-3 p-5 md:grid-cols-2">
              {available.map((template) => {
                const checked = selected.includes(template.key);
                return (
                  <label
                    key={template.key}
                    className={cn(
                      "flex cursor-pointer gap-3 rounded-xl border p-4 transition",
                      checked
                        ? "border-brand bg-brand-soft/50 ring-4 ring-brand/10"
                        : "border-line hover:border-line-strong hover:bg-surface-2/60",
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggle(template.key)}
                      className="mt-1 size-4 shrink-0 accent-[var(--color-brand)]"
                    />
                    <span className="min-w-0">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-fg">{template.name}</span>
                        {template.recommended && (
                          <Badge tone="brand">
                            <Sparkles className="size-3" /> Recommended
                          </Badge>
                        )}
                        <Badge tone="neutral">{template.actionType.replaceAll("_", " ")}</Badge>
                      </span>
                      <span className="mt-1 block text-xs text-fg-muted">
                        {template.description}
                      </span>
                      <span className="mt-2 block truncate text-xs text-fg-subtle">
                        {template.matchType === "fallback"
                          ? "Answers when no other rule matches"
                          : template.keywords.join(", ")}
                      </span>
                      {template.responseText && (
                        <span className="mt-2 flex gap-1.5 rounded-lg bg-surface-2 px-2.5 py-2 text-xs text-fg-soft">
                          <MessageSquareText className="mt-0.5 size-3 shrink-0 text-fg-subtle" />
                          <span className="line-clamp-3 whitespace-pre-line">
                            {template.responseText}
                          </span>
                        </span>
                      )}
                    </span>
                  </label>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-surface-2/40 px-5 py-4">
              <p className="text-sm text-fg-muted">
                {selected.length} selected. Rules are added active; edit or pause any of them below.
              </p>
              <Button disabled={applying || selected.length === 0} onClick={apply}>
                {applying
                  ? "Adding…"
                  : `Add ${selected.length || ""} rule${selected.length === 1 ? "" : "s"}`}
              </Button>
            </div>
            {error && <p className="px-5 pb-4 text-sm text-danger">{error}</p>}
          </motion.div>
        )}
      </AnimatePresence>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Change history

export function HistoryPanel({ businessId }: { businessId: string }) {
  const [expanded, setExpanded] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const query = useQuery({
    queryKey: automationKey(businessId, "history"),
    queryFn: async () =>
      (
        await apiFetch<{ changes: RuleChange[] }>(
          `/api/platform/businesses/${businessId}/automation/history`,
        )
      ).changes ?? [],
    retry: false,
  });
  const changes = query.data ?? [];
  const visible = showAll ? changes : changes.slice(0, 8);

  return (
    <Card>
      <CardHeader
        title={
          <span className="flex items-center gap-2">
            <History className="size-4 text-fg-subtle" /> Change history
          </span>
        }
        description="Every change to this business's automation: who made it, when, and what changed."
      />
      {query.isPending ? (
        <div className="space-y-3 p-5">
          <Skeleton className="h-12" />
          <Skeleton className="h-12" />
        </div>
      ) : query.isError ? (
        <p className="p-5 text-sm text-fg-subtle">
          History becomes available once the latest database migration is applied.
        </p>
      ) : changes.length === 0 ? (
        <p className="p-5 text-sm text-fg-subtle">
          No changes recorded yet. Changes made from now on appear here.
        </p>
      ) : (
        <ol className="relative p-5">
          <span className="absolute bottom-8 left-[29px] top-8 w-px bg-line" aria-hidden />
          {visible.map((change) => {
            const meta = CHANGE_ACTION[change.action];
            const diff = diffSnapshots(change.before, change.after);
            const isOpen = expanded === change.id;
            return (
              <li key={change.id} className="relative flex gap-4 pb-4 last:pb-0">
                <span
                  className={cn(
                    "relative z-10 mt-1.5 size-2.5 shrink-0 rounded-full ring-4 ring-surface",
                    change.actor_kind === "business" ? "bg-violet" : "bg-brand",
                  )}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-fg">{change.rule_name}</span>
                    <Badge tone={meta.tone}>{meta.label}</Badge>
                    <span className="text-xs text-fg-subtle">{timeAgo(change.created_at)}</span>
                  </div>
                  <p className="mt-0.5 text-xs text-fg-muted">
                    {change.actor_email ?? "Unknown user"} ·{" "}
                    {change.actor_kind === "business" ? "Business" : "EzGro team"}
                  </p>
                  {diff.length > 0 && (
                    <>
                      <button
                        type="button"
                        onClick={() => setExpanded(isOpen ? null : change.id)}
                        className="mt-1 text-xs font-medium text-brand-ink hover:underline"
                      >
                        {isOpen
                          ? "Hide changes"
                          : `Show ${diff.length} change${diff.length === 1 ? "" : "s"}`}
                      </button>
                      <AnimatePresence initial={false}>
                        {isOpen && (
                          <motion.dl
                            initial={{ height: 0, opacity: 0 }}
                            animate={{ height: "auto", opacity: 1 }}
                            exit={{ height: 0, opacity: 0 }}
                            className="mt-2 space-y-2 overflow-hidden"
                          >
                            {diff.map((row) => (
                              <div
                                key={row.key}
                                className="rounded-lg border border-line bg-bg/60 p-3 text-xs"
                              >
                                <dt className="font-semibold text-fg-soft">{row.label}</dt>
                                <dd className="mt-1 whitespace-pre-line text-danger line-through decoration-danger/40">
                                  {row.from}
                                </dd>
                                <dd className="mt-1 whitespace-pre-line text-success">{row.to}</dd>
                              </div>
                            ))}
                          </motion.dl>
                        )}
                      </AnimatePresence>
                    </>
                  )}
                </div>
              </li>
            );
          })}
          {changes.length > 8 && (
            <li className="pl-7 pt-2">
              <button
                type="button"
                onClick={() => setShowAll((v) => !v)}
                className="text-sm font-medium text-brand-ink hover:underline"
              >
                {showAll ? "Show fewer" : `Show all ${changes.length}`}
              </button>
            </li>
          )}
        </ol>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Platform overview: requests waiting across all businesses

export function PendingRequestsCard() {
  const query = useQuery({
    queryKey: ["platform", "automation-requests"],
    queryFn: async () =>
      (await apiFetch<{ requests: ChangeRequest[] }>("/api/platform/automation-requests"))
        .requests ?? [],
    retry: false,
  });
  const requests = query.data ?? [];
  if (query.isPending || query.isError || requests.length === 0) return null;
  return (
    <Card className="ring-2 ring-warning/25">
      <CardHeader
        title={
          <span className="flex items-center gap-2">
            <Inbox className="size-4 text-warning" /> Automation change requests
            <Badge tone="warning">{requests.length} waiting</Badge>
          </span>
        }
        description="Businesses asking the EzGro team to change their WhatsApp automation."
      />
      <ul className="divide-y divide-line">
        {requests.slice(0, 5).map((request) => (
          <li key={request.id}>
            <Link
              href={`/admin/businesses/${request.business_id}/configuration`}
              className="flex items-start gap-3 px-5 py-3.5 transition hover:bg-surface-2/60"
            >
              <Badge tone={REQUEST_STATUS[request.status].tone} dot>
                {REQUEST_STATUS[request.status].label}
              </Badge>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-fg">
                  {request.business_name ?? "Business"}
                </span>
                <span className="block truncate text-sm text-fg-muted">{request.message}</span>
              </span>
              <span className="shrink-0 text-xs text-fg-subtle">{timeAgo(request.created_at)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}
