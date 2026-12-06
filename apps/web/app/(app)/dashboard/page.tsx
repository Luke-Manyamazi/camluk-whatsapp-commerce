"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { motion } from "motion/react";
import {
  ArrowRight,
  ArrowUpRight,
  Inbox,
  MessagesSquare,
  Package,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Target,
  Users,
} from "lucide-react";
import { apiFetch, getActiveBusinessId } from "@/lib/api";
import { serviceCategoryLabel } from "@/lib/service-categories";
import { Badge, type Tone } from "@/components/ui/badge";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { StatCard } from "@/components/ui/stat-card";
import { useAttentionCounts } from "@/components/shell/use-counts";

type Conversation = {
  id: string;
  customerName: string;
  phone: string;
  lastMessage: string;
  status: string;
  updatedAt: string;
};
type Lead = {
  id: string;
  customerName: string;
  phone: string;
  serviceCategory: string | null;
  status: string;
  createdAt?: string;
  updatedAt: string;
};
type Pagination = { total: number };
type LeadSummary = {
  total: number;
  new: number;
  contacted: number;
  qualified: number;
  converted: number;
  lost: number;
};
type Business = { id: string; name: string; status: string };
type Campaign = {
  id: string;
  name: string;
  status: string;
  sent: number;
  replied: number;
  interested: number;
};

const EMPTY_SUMMARY: LeadSummary = {
  total: 0,
  new: 0,
  contacted: 0,
  qualified: 0,
  converted: 0,
  lost: 0,
};

const STATUS_TONE: Record<string, Tone> = {
  open: "info",
  new: "info",
  contacted: "warning",
  qualified: "success",
  converted: "violet",
  "human-handoff": "brand",
  lost: "danger",
  closed: "neutral",
};

function greeting() {
  const hour = new Date().getHours();
  return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}

function timeAgo(value: string) {
  const seconds = Math.max(1, Math.round((Date.now() - new Date(value).getTime()) / 1000));
  const units: Array<[number, string]> = [
    [86400, "d"],
    [3600, "h"],
    [60, "m"],
  ];
  for (const [size, label] of units)
    if (seconds >= size) return `${Math.floor(seconds / size)}${label} ago`;
  return "just now";
}

/** New leads per day over the last 14 days (from the latest 50 leads). */
function leadsPerDay(leads: Lead[]) {
  const days = Array.from({ length: 14 }, (_, i) => {
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() - (13 - i));
    return { date, count: 0 };
  });
  for (const lead of leads) {
    const created = new Date(lead.createdAt ?? lead.updatedAt);
    created.setHours(0, 0, 0, 0);
    const day = days.find((d) => d.date.getTime() === created.getTime());
    if (day) day.count += 1;
  }
  return days;
}

function LeadChart({ leads }: { leads: Lead[] }) {
  const days = leadsPerDay(leads);
  const max = Math.max(1, ...days.map((d) => d.count));
  const total = days.reduce((sum, d) => sum + d.count, 0);
  return (
    <Card className="lg:col-span-2">
      <CardHeader
        title="New leads"
        description={`${total} in the last 14 days`}
        action={
          <Link
            href="/leads"
            className="flex items-center gap-1 text-xs font-semibold text-brand-ink hover:underline"
          >
            All leads <ArrowRight className="size-3.5" />
          </Link>
        }
      />
      <div className="flex h-52 items-end gap-1.5 px-5 pb-5 pt-6 sm:gap-2.5">
        {days.map((day, i) => (
          <div
            key={day.date.toISOString()}
            className="group flex h-full flex-1 flex-col items-center justify-end gap-2"
          >
            <span className="text-[10px] font-semibold text-fg-muted opacity-0 transition group-hover:opacity-100">
              {day.count}
            </span>
            <motion.div
              initial={{ height: 0 }}
              animate={{ height: `${Math.max(4, (day.count / max) * 100)}%` }}
              transition={{ duration: 0.6, delay: i * 0.03, ease: [0.22, 1, 0.36, 1] }}
              className={
                day.count > 0
                  ? "bg-gradient-brand w-full rounded-lg shadow-[var(--shadow-glow)]"
                  : "w-full rounded-lg bg-surface-2"
              }
            />
            <span className="text-[10px] text-fg-subtle">
              {i % 2 === 1
                ? day.date.toLocaleDateString(undefined, { day: "numeric", month: "short" })
                : " "}
            </span>
          </div>
        ))}
      </div>
    </Card>
  );
}

function Pipeline({ summary }: { summary: LeadSummary }) {
  const stages: Array<{ key: keyof LeadSummary; label: string; color: string }> = [
    { key: "new", label: "New", color: "var(--info)" },
    { key: "contacted", label: "Contacted", color: "var(--warning)" },
    { key: "qualified", label: "Qualified", color: "var(--success)" },
    { key: "converted", label: "Converted", color: "var(--violet)" },
    { key: "lost", label: "Lost", color: "var(--danger)" },
  ];
  const total = Math.max(1, summary.total);
  const conversion = summary.total ? Math.round((summary.converted / summary.total) * 100) : 0;
  return (
    <Card>
      <CardHeader title="Lead pipeline" description={`${conversion}% converted overall`} />
      <div className="space-y-4 p-5">
        <div className="flex h-3 overflow-hidden rounded-full bg-surface-2">
          {stages.map((stage) => (
            <motion.div
              key={stage.key}
              initial={{ width: 0 }}
              animate={{ width: `${(summary[stage.key] / total) * 100}%` }}
              transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
              style={{ background: stage.color }}
            />
          ))}
        </div>
        <ul className="space-y-2.5">
          {stages.map((stage) => (
            <li key={stage.key} className="flex items-center justify-between text-sm">
              <span className="flex items-center gap-2 text-fg-muted">
                <span className="size-2.5 rounded-full" style={{ background: stage.color }} />
                {stage.label}
              </span>
              <span className="font-semibold text-fg">{summary[stage.key]}</span>
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
}

function EnginePanel() {
  const counts = useAttentionCounts();
  const campaigns = useQuery({
    queryKey: ["engine", "campaigns"],
    queryFn: () => apiFetch<{ campaigns: Campaign[] }>("/api/engine/campaigns"),
    retry: false,
  });
  const list = campaigns.data?.campaigns ?? [];
  const sent = list.reduce((sum, c) => sum + c.sent, 0);
  const interested = list.reduce((sum, c) => sum + c.interested, 0);
  const tiles = [
    {
      label: "Approvals waiting",
      value: counts.approvals,
      href: "/engine/approvals",
      icon: ShieldCheck,
    },
    { label: "Replies to review", value: counts.replies, href: "/engine/replies", icon: Inbox },
    { label: "Emails sent", value: sent, href: "/engine/campaigns", icon: Send },
    { label: "Interested", value: interested, href: "/engine/campaigns", icon: Sparkles },
  ];
  return (
    <Card className="relative overflow-hidden">
      <div className="bg-gradient-brand pointer-events-none absolute -right-16 -top-16 size-48 rounded-full opacity-[0.12] blur-3xl" />
      <CardHeader
        title={
          <span className="flex items-center gap-2">
            <Sparkles className="size-4 text-brand-ink" /> AI Business Engine
          </span>
        }
        description="Finds, qualifies and pitches new customers. Nothing is sent without your approval."
        action={
          <ButtonLink href="/engine" size="sm">
            New objective
          </ButtonLink>
        }
      />
      <div className="grid grid-cols-2 gap-3 p-5">
        {tiles.map((tile) => {
          const Icon = tile.icon;
          return (
            <Link
              key={tile.label}
              href={tile.href}
              className="group rounded-xl border border-line bg-surface-2/60 p-3.5 transition hover:border-brand/30 hover:bg-brand-soft"
            >
              <div className="flex items-center justify-between">
                <Icon className="size-4 text-fg-subtle group-hover:text-brand-ink" />
                <ArrowUpRight className="size-3.5 text-fg-subtle opacity-0 transition group-hover:opacity-100" />
              </div>
              <p className="mt-3 font-display text-2xl font-bold text-fg">{tile.value}</p>
              <p className="text-xs text-fg-muted">{tile.label}</p>
            </Link>
          );
        })}
      </div>
    </Card>
  );
}

export default function DashboardPage() {
  const query = useQuery({
    queryKey: ["dashboard", "overview"],
    queryFn: async () => {
      const [businesses, services, conversations, leads, customers] = await Promise.all([
        apiFetch<{ businesses: Business[] }>("/api/businesses"),
        apiFetch<{ services: unknown[] }>("/api/services"),
        apiFetch<{ conversations: Conversation[]; pagination: Pagination }>(
          "/api/conversations?page=1&limit=6",
        ),
        apiFetch<{ leads: Lead[]; pagination: Pagination; summary: LeadSummary }>(
          "/api/leads?page=1&limit=50",
        ),
        apiFetch<{ pagination: Pagination }>("/api/customers?page=1&limit=1"),
      ]);
      const activeId = getActiveBusinessId();
      const business =
        businesses.businesses.find((b) => b.id === activeId && b.status === "active") ??
        businesses.businesses.find((b) => b.status === "active") ??
        null;
      return {
        business,
        services: services.services?.length ?? 0,
        conversations: conversations.conversations ?? [],
        conversationTotal: conversations.pagination?.total ?? 0,
        leads: leads.leads ?? [],
        summary: leads.summary ?? EMPTY_SUMMARY,
        customerTotal: customers.pagination?.total ?? 0,
      };
    },
  });
  const data = query.data;
  const summary = data?.summary ?? EMPTY_SUMMARY;
  const open = summary.new + summary.contacted + summary.qualified;
  const perDay = leadsPerDay(data?.leads ?? []).map((d) => d.count);

  return (
    <div className="space-y-6 p-4 md:p-8">
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        className="relative overflow-hidden rounded-3xl border border-line bg-surface p-6 shadow-[var(--shadow-card)] md:p-8"
      >
        <div className="bg-grid pointer-events-none absolute inset-0 opacity-60 [mask-image:radial-gradient(ellipse_at_top_right,black,transparent_70%)]" />
        <div className="bg-gradient-brand pointer-events-none absolute -right-20 -top-24 size-72 rounded-full opacity-20 blur-3xl" />
        <div className="relative flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand-ink">
              {data?.business?.name ?? "Your business"}
            </p>
            <h1 className="mt-1 text-3xl font-bold text-fg md:text-4xl">
              {greeting()}{" "}
              <span className="inline-block origin-[70%_70%] animate-[wave_2s_ease-in-out_1]">
                👋
              </span>
            </h1>
            <p className="mt-2 max-w-xl text-sm text-fg-muted">
              Here&apos;s what&apos;s happening with your WhatsApp sales and growth engine today.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Badge tone="success" dot>
              System online
            </Badge>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void query.refetch()}
              disabled={query.isFetching}
            >
              <RefreshCw className={query.isFetching ? "size-3.5 animate-spin" : "size-3.5"} />{" "}
              Refresh
            </Button>
          </div>
        </div>
      </motion.div>

      {query.isError && (
        <Card className="border-danger/30 p-4 text-sm text-danger">
          Some dashboard data could not be loaded. Check your connection and refresh.
        </Card>
      )}

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {query.isPending ? (
          Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-[150px] rounded-2xl" />
          ))
        ) : (
          <>
            <StatCard
              index={0}
              label="Conversations"
              value={data!.conversationTotal}
              hint="All WhatsApp chats"
              icon={MessagesSquare}
              accent="info"
            />
            <StatCard
              index={1}
              label="New leads"
              value={summary.new}
              hint="Awaiting follow-up"
              icon={Target}
              accent="brand"
              trend={perDay}
            />
            <StatCard
              index={2}
              label="Customers"
              value={data!.customerTotal}
              hint="In your CRM"
              icon={Users}
              accent="success"
            />
            <StatCard
              index={3}
              label="Open requests"
              value={open}
              hint={`${data!.services} services offered`}
              icon={Package}
              accent="violet"
            />
          </>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <LeadChart leads={data?.leads ?? []} />
        <Pipeline summary={summary} />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            title="Recent conversations"
            description="Latest WhatsApp activity"
            action={
              <Link
                href="/conversations"
                className="flex items-center gap-1 text-xs font-semibold text-brand-ink hover:underline"
              >
                Open inbox <ArrowRight className="size-3.5" />
              </Link>
            }
          />
          <div className="p-3">
            {query.isPending ? (
              <div className="space-y-2 p-2">
                {Array.from({ length: 4 }, (_, i) => (
                  <Skeleton key={i} className="h-14" />
                ))}
              </div>
            ) : data!.conversations.length === 0 ? (
              <EmptyState
                icon={MessagesSquare}
                title="No conversations yet"
                description="Chats appear here as soon as customers message your WhatsApp number."
              />
            ) : (
              <ul>
                {data!.conversations.map((c, i) => (
                  <motion.li
                    key={c.id}
                    initial={{ opacity: 0, x: -6 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: i * 0.04 }}
                  >
                    <Link
                      href={`/conversations/${c.id}`}
                      className="flex items-center gap-3 rounded-xl px-3 py-3 transition hover:bg-surface-2"
                    >
                      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-soft font-display text-sm font-bold text-brand-ink">
                        {(c.customerName || "?").slice(0, 1).toUpperCase()}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center justify-between gap-2">
                          <span className="truncate text-sm font-semibold text-fg">
                            {c.customerName || c.phone}
                          </span>
                          <span className="shrink-0 text-[11px] text-fg-subtle">
                            {timeAgo(c.updatedAt)}
                          </span>
                        </span>
                        <span className="block truncate text-sm text-fg-muted">
                          {c.lastMessage || "No messages yet"}
                        </span>
                      </span>
                      <Badge tone={STATUS_TONE[c.status] ?? "neutral"}>
                        {c.status.replace(/-/g, " ")}
                      </Badge>
                    </Link>
                  </motion.li>
                ))}
              </ul>
            )}
          </div>
        </Card>
        <EnginePanel />
      </div>

      <Card>
        <CardHeader
          title="Latest leads"
          description="Newest service requests"
          action={
            <Link
              href="/leads"
              className="flex items-center gap-1 text-xs font-semibold text-brand-ink hover:underline"
            >
              Manage leads <ArrowRight className="size-3.5" />
            </Link>
          }
        />
        <div className="overflow-x-auto p-3">
          {query.isPending ? (
            <Skeleton className="m-2 h-32" />
          ) : data!.leads.length === 0 ? (
            <EmptyState
              icon={Target}
              title="No leads yet"
              description="Leads are created from WhatsApp conversations and outreach replies."
            />
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase tracking-wider text-fg-subtle">
                <tr>
                  <th className="px-3 py-2 font-semibold">Customer</th>
                  <th className="px-3 py-2 font-semibold">Service</th>
                  <th className="px-3 py-2 font-semibold">Status</th>
                  <th className="px-3 py-2 text-right font-semibold">Updated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data!.leads.slice(0, 6).map((lead) => (
                  <tr key={lead.id} className="transition hover:bg-surface-2/60">
                    <td className="px-3 py-3">
                      <Link
                        href={`/leads/${lead.id}`}
                        className="font-semibold text-fg hover:text-brand-ink"
                      >
                        {lead.customerName || lead.phone || "Customer"}
                      </Link>
                      <p className="text-xs text-fg-subtle">{lead.phone}</p>
                    </td>
                    <td className="px-3 py-3 text-fg-muted">
                      {serviceCategoryLabel(lead.serviceCategory)}
                    </td>
                    <td className="px-3 py-3">
                      <Badge tone={STATUS_TONE[lead.status] ?? "neutral"} dot>
                        {lead.status}
                      </Badge>
                    </td>
                    <td className="px-3 py-3 text-right text-xs text-fg-subtle">
                      {timeAgo(lead.updatedAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </Card>
    </div>
  );
}
