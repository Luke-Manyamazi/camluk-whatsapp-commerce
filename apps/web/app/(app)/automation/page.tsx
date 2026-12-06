"use client";

import { FormEvent, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import {
  Bot,
  CheckCircle2,
  Lock,
  MessageSquareText,
  Pencil,
  Send,
  Sparkles,
  Zap,
} from "lucide-react";
import { apiFetch, getActiveBusinessId } from "@/lib/api";
import { errorMessage } from "@/lib/query";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import { StatCard } from "@/components/ui/stat-card";
import { REQUEST_STATUS, timeAgo, type ChangeRequest } from "@/components/automation/governance";
import { cn } from "@/lib/cn";

type Rule = {
  id: string;
  name: string;
  description: string | null;
  enabled: boolean;
  priority: number;
  match_type: string;
  keywords: string[];
  response_text: string | null;
  action_type: string;
};

const MAX_REPLY = 1000;
const field =
  "w-full rounded-xl border border-line-strong bg-bg px-4 py-3 text-sm text-fg outline-none transition placeholder:text-fg-subtle focus:border-brand focus:ring-4 focus:ring-brand/15";

function useCanManage() {
  const businesses = useQuery({
    queryKey: ["businesses"],
    queryFn: () =>
      apiFetch<{ businesses: { id: string; role: string; status: string }[] }>("/api/businesses"),
    staleTime: 5 * 60_000,
  });
  const list = businesses.data?.businesses ?? [];
  const active = list.find((b) => b.id === getActiveBusinessId()) ?? list[0];
  return active?.role === "owner" || active?.role === "admin";
}

function RuleCard({ rule, canEdit }: { rule: Rule; canEdit: boolean }) {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(rule.response_text ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function save(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const result = await apiFetch<{ rule: Rule }>(`/api/automation/rules/${rule.id}/reply`, {
        method: "PATCH",
        body: JSON.stringify({ responseText: text }),
      });
      queryClient.setQueryData<Rule[]>(["automation", "rules"], (current) =>
        current?.map((item) => (item.id === rule.id ? { ...item, ...result.rule } : item)),
      );
      setEditing(false);
    } catch (err) {
      setError(errorMessage(err, "Unable to save the reply."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <motion.article
      layout
      className="rounded-2xl border border-line bg-bg/50 p-5 transition hover:border-line-strong"
    >
      <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-semibold text-fg">{rule.name}</h3>
            <Badge tone={rule.enabled ? "success" : "neutral"} dot>
              {rule.enabled ? "Active" : "Paused"}
            </Badge>
          </div>
          <p className="mt-1.5 text-sm text-fg-muted">
            {rule.description || "Configured automation for your business."}
          </p>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {rule.keywords.map((keyword) => (
              <span
                key={keyword}
                className="rounded-md border border-line bg-surface px-2 py-0.5 text-xs text-fg-muted"
              >
                {keyword}
              </span>
            ))}
          </div>
        </div>
        <div className="shrink-0 md:text-right">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-fg-subtle">
            Action
          </p>
          <p className="mt-1 text-sm capitalize text-fg-soft">
            {rule.action_type.replaceAll("_", " ")}
          </p>
        </div>
      </div>

      {rule.response_text && (
        <div className="mt-4 rounded-xl border border-line bg-surface p-4">
          <div className="flex items-center justify-between gap-3">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-fg-subtle">
              <MessageSquareText className="size-3.5" /> Customer reply
            </p>
            {canEdit && !editing && (
              <button
                type="button"
                onClick={() => {
                  setText(rule.response_text ?? "");
                  setError("");
                  setEditing(true);
                }}
                className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-brand-ink transition hover:bg-brand-soft"
              >
                <Pencil className="size-3" /> Edit wording
              </button>
            )}
          </div>
          <AnimatePresence mode="wait" initial={false}>
            {editing ? (
              <motion.form
                key="edit"
                onSubmit={save}
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                className="overflow-hidden"
              >
                <textarea
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  maxLength={MAX_REPLY}
                  rows={4}
                  autoFocus
                  className={cn(field, "mt-3 resize-y")}
                />
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs text-fg-subtle">
                    {text.length}/{MAX_REPLY} · Only the wording changes; the EzGro team manages
                    when it is sent.
                  </span>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setEditing(false)}
                      disabled={saving}
                    >
                      Cancel
                    </Button>
                    <Button
                      type="submit"
                      size="sm"
                      disabled={saving || !text.trim() || text.trim() === rule.response_text}
                    >
                      {saving ? "Saving…" : "Save reply"}
                    </Button>
                  </div>
                </div>
                {error && <p className="mt-2 text-sm text-danger">{error}</p>}
              </motion.form>
            ) : (
              <motion.p
                key="view"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="mt-2 whitespace-pre-line text-sm leading-relaxed text-fg"
              >
                {rule.response_text}
              </motion.p>
            )}
          </AnimatePresence>
        </div>
      )}
    </motion.article>
  );
}

function RequestForm({ rules }: { rules: Rule[] }) {
  const queryClient = useQueryClient();
  const [message, setMessage] = useState("");
  const [ruleId, setRuleId] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSending(true);
    setError("");
    try {
      await apiFetch("/api/automation/requests", {
        method: "POST",
        body: JSON.stringify({ message, ruleId: ruleId || null }),
      });
      setMessage("");
      setRuleId("");
      setSent(true);
      void queryClient.invalidateQueries({ queryKey: ["automation", "requests"] });
    } catch (err) {
      setError(errorMessage(err, "Unable to send the request."));
    } finally {
      setSending(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3 p-5">
      <textarea
        value={message}
        onChange={(e) => {
          setMessage(e.target.value);
          setSent(false);
        }}
        maxLength={2000}
        rows={4}
        required
        className={cn(field, "resize-y")}
        placeholder="e.g. When customers ask about delivery to Chitungwiza, tell them it's $10 and takes 2 days."
      />
      <div className="flex flex-wrap items-center gap-3">
        <select
          value={ruleId}
          onChange={(e) => setRuleId(e.target.value)}
          className={cn(field, "w-auto py-2")}
          aria-label="Related automation"
        >
          <option value="">New automation / general</option>
          {rules.map((rule) => (
            <option key={rule.id} value={rule.id}>
              About: {rule.name}
            </option>
          ))}
        </select>
        <div className="ml-auto flex items-center gap-3">
          <AnimatePresence>
            {sent && (
              <motion.span
                initial={{ opacity: 0, x: 6 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0 }}
                className="flex items-center gap-1 text-sm text-success"
              >
                <CheckCircle2 className="size-4" /> Sent to the EzGro team
              </motion.span>
            )}
          </AnimatePresence>
          <Button type="submit" disabled={sending || !message.trim()}>
            <Send className="size-4" /> {sending ? "Sending…" : "Send request"}
          </Button>
        </div>
      </div>
      {error && <p className="text-sm text-danger">{error}</p>}
    </form>
  );
}

export default function AutomationPage() {
  const canManage = useCanManage();
  const rulesQuery = useQuery({
    queryKey: ["automation", "rules"],
    queryFn: async () => (await apiFetch<{ rules: Rule[] }>("/api/automation/rules")).rules ?? [],
  });
  const requestsQuery = useQuery({
    queryKey: ["automation", "requests"],
    queryFn: async () =>
      (await apiFetch<{ requests: ChangeRequest[] }>("/api/automation/requests")).requests ?? [],
    retry: false,
  });
  const rules = rulesQuery.data ?? [];
  const requests = requestsQuery.data ?? [];
  const pending = requests.filter((r) => r.status === "open" || r.status === "in_progress");
  const ruleName = (id: string | null) => rules.find((rule) => rule.id === id)?.name;

  return (
    <div className="space-y-6 p-4 md:p-8">
      <PageHeader
        eyebrow="Business automation"
        title="Automation"
        description="The EzGro team runs the rules that turn customer WhatsApp messages into replies, leads and handoffs. Review them here, fine-tune reply wording, and ask for changes."
      />

      {rulesQuery.error && (
        <div className="rounded-xl border border-danger/20 bg-danger/10 px-4 py-3 text-sm text-danger">
          {errorMessage(rulesQuery.error, "Failed to load automation.")}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Active automations"
          value={rulesQuery.isPending ? "—" : rules.filter((r) => r.enabled).length}
          icon={Zap}
          accent="success"
          index={0}
          hint={`${rules.length} configured`}
        />
        <StatCard
          label="Replies you can edit"
          value={rulesQuery.isPending ? "—" : rules.filter((r) => r.response_text).length}
          icon={MessageSquareText}
          accent="violet"
          index={1}
          hint={canManage ? "Owners & admins" : "Ask an owner or admin"}
        />
        <StatCard
          label="Open requests"
          value={requestsQuery.isPending ? "—" : pending.length}
          icon={Send}
          accent="brand"
          index={2}
          hint="Waiting on the EzGro team"
        />
      </div>

      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <Card>
          <CardHeader
            title="What EzGro is handling"
            description="These rules run automatically when matching customer messages arrive."
            action={
              <Badge tone="neutral">
                <Lock className="size-3" /> Managed for you
              </Badge>
            }
          />
          <div className="space-y-3 p-5">
            {rulesQuery.isPending ? (
              [0, 1, 2].map((i) => <Skeleton key={i} className="h-36 rounded-2xl" />)
            ) : rules.length === 0 ? (
              <EmptyState
                icon={Bot}
                title="No automation yet"
                description="Send the EzGro team a request describing what your WhatsApp assistant should handle, and we'll set it up."
              />
            ) : (
              rules.map((rule) => <RuleCard key={rule.id} rule={rule} canEdit={canManage} />)
            )}
          </div>
        </Card>

        <div className="space-y-6">
          <Card className="overflow-hidden">
            <div className="bg-gradient-brand relative px-5 py-4 text-brand-fg">
              <Sparkles className="absolute right-4 top-4 size-5 opacity-60" />
              <h2 className="font-semibold">Need a change?</h2>
              <p className="mt-1 text-sm opacity-80">
                Describe what your assistant should do differently. The EzGro team sets it up and
                you can track it below.
              </p>
            </div>
            {canManage ? (
              <RequestForm rules={rules} />
            ) : (
              <p className="p-5 text-sm text-fg-muted">
                Ask a business owner or admin to send change requests to the EzGro team.
              </p>
            )}
          </Card>

          <Card>
            <CardHeader
              title="Your requests"
              description="Changes you've asked the EzGro team for."
            />
            <div className="divide-y divide-line">
              {requestsQuery.isPending ? (
                <div className="space-y-3 p-5">
                  <Skeleton className="h-14" />
                  <Skeleton className="h-14" />
                </div>
              ) : requests.length === 0 ? (
                <p className="p-5 text-sm text-fg-subtle">No requests yet.</p>
              ) : (
                requests.map((request) => (
                  <div key={request.id} className="p-5">
                    <div className="flex items-center justify-between gap-2">
                      <Badge tone={REQUEST_STATUS[request.status].tone} dot>
                        {REQUEST_STATUS[request.status].label}
                      </Badge>
                      <span className="text-xs text-fg-subtle">{timeAgo(request.created_at)}</span>
                    </div>
                    <p className="mt-2 line-clamp-3 text-sm text-fg">{request.message}</p>
                    {ruleName(request.rule_id) && (
                      <p className="mt-1 text-xs text-fg-subtle">
                        About: {ruleName(request.rule_id)}
                      </p>
                    )}
                    {request.resolution_note && (
                      <p className="mt-2 rounded-lg bg-surface-2 px-3 py-2 text-xs text-fg-muted">
                        <span className="font-semibold text-fg-soft">EzGro team: </span>
                        {request.resolution_note}
                      </p>
                    )}
                  </div>
                ))
              )}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
