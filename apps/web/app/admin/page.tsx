"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { motion } from "motion/react";
import {
  ArrowRight,
  Building2,
  LayoutDashboard,
  MessagesSquare,
  Plus,
  RefreshCw,
  Settings2,
  ShieldCheck,
  Target,
  UserPlus,
  Users,
  Workflow,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { errorMessage } from "@/lib/query";
import BusinessTable from "@/components/admin/business-table";
import { PendingRequestsCard } from "@/components/admin/automation-panels";
import { TenantAvatar } from "@/components/admin/tenant-avatar";
import type { TenantSummary } from "@/components/admin/tenant";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { StatCard } from "@/components/ui/stat-card";

type PlatformMe = { userId: string; role: "super_admin" | "support_admin" };

const LIFECYCLE = [
  { icon: ShieldCheck, title: "Platform admin", body: "Camluk staff manage tenants here." },
  { icon: Building2, title: "Create business", body: "A new isolated tenant and slug." },
  { icon: UserPlus, title: "Owner membership", body: "The owner gets access to their workspace." },
  {
    icon: LayoutDashboard,
    title: "Business workspace",
    body: "Isolated data, roles and settings.",
  },
  { icon: Workflow, title: "Go live", body: "Services, WhatsApp, automation and the AI engine." },
];

export default function PlatformOverviewPage() {
  const query = useQuery({
    queryKey: ["platform", "overview"],
    queryFn: async () => {
      const [me, data] = await Promise.all([
        apiFetch<PlatformMe>("/api/platform/me"),
        apiFetch<{ businesses: TenantSummary[] }>("/api/platform/businesses"),
      ]);
      return { me, businesses: data.businesses ?? [] };
    },
  });
  const businesses = query.data?.businesses ?? [];
  const totals = businesses.reduce(
    (acc, b) => ({
      members: acc.members + b.members,
      customers: acc.customers + b.customers,
      leads: acc.leads + b.leads,
      conversations: acc.conversations + b.conversations,
    }),
    { members: 0, customers: 0, leads: 0, conversations: 0 },
  );
  const byStatus = (status: string) => businesses.filter((b) => b.status === status).length;
  const active = byStatus("active");
  const suspended = byStatus("suspended");
  const archived = byStatus("archived");
  const top = [...businesses]
    .sort((a, b) => b.conversations + b.leads - (a.conversations + a.leads))
    .slice(0, 5);
  const topMax = Math.max(1, ...top.map((b) => b.conversations + b.leads));
  const roleLabel = query.data?.me.role.replace(/_/g, " ");

  return (
    <div className="space-y-6 p-4 md:p-8">
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        className="relative overflow-hidden rounded-3xl bg-[#120b05] p-6 text-white shadow-[var(--shadow-lift)] md:p-8"
      >
        <div className="bg-gradient-brand absolute -right-20 -top-28 size-80 rounded-full opacity-40 blur-[100px]" />
        <div className="bg-grid absolute inset-0 opacity-[0.07] [mask-image:radial-gradient(ellipse_at_top_right,black,transparent_70%)]" />
        <div className="relative flex flex-wrap items-end justify-between gap-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#ff9a3d]">
              Platform control centre
            </p>
            <h1 className="mt-2 text-3xl font-bold md:text-4xl">Manage every Camluk business</h1>
            <p className="mt-2 max-w-xl text-sm text-white/65">
              Each business is an isolated tenant. Create them, set them up and keep an eye on their
              health from here{roleLabel ? ` — signed in as ${roleLabel}` : ""}.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              onClick={() => void query.refetch()}
              disabled={query.isFetching}
              className="border-white/20 bg-white/5 text-white hover:bg-white/10"
            >
              <RefreshCw className={query.isFetching ? "size-4 animate-spin" : "size-4"} /> Refresh
            </Button>
            <ButtonLink href="/admin/businesses/new">
              <Plus className="size-4" /> Create business
            </ButtonLink>
          </div>
        </div>
      </motion.div>

      {query.isError && (
        <Card className="border-danger/30 p-4 text-sm text-danger">
          {errorMessage(query.error, "Unable to load platform data.")}
        </Card>
      )}

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {query.isPending ? (
          Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-[140px] rounded-2xl" />
          ))
        ) : (
          <>
            <StatCard
              index={0}
              label="Businesses"
              value={businesses.length}
              hint={`${active} active`}
              icon={Building2}
              accent="brand"
            />
            <StatCard
              index={1}
              label="Members"
              value={totals.members}
              hint="Business memberships"
              icon={Users}
              accent="violet"
            />
            <StatCard
              index={2}
              label="Customers"
              value={totals.customers}
              hint={`${totals.leads} leads across tenants`}
              icon={Target}
              accent="success"
            />
            <StatCard
              index={3}
              label="Conversations"
              value={totals.conversations}
              hint="WhatsApp chats, all tenants"
              icon={MessagesSquare}
              accent="info"
            />
          </>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader
            title="Tenant health"
            description={`${businesses.length} businesses on the platform`}
          />
          <div className="space-y-4 p-5">
            <div className="flex h-3 overflow-hidden rounded-full bg-surface-2">
              {[
                [active, "var(--success)"],
                [suspended, "var(--warning)"],
                [archived, "var(--fg-subtle)"],
              ].map(([count, color], i) => (
                <motion.div
                  key={i}
                  initial={{ width: 0 }}
                  animate={{
                    width: `${((count as number) / Math.max(1, businesses.length)) * 100}%`,
                  }}
                  transition={{ duration: 0.7 }}
                  style={{ background: color as string }}
                />
              ))}
            </div>
            {[
              ["Active", active, "var(--success)", "Operating normally"],
              ["Suspended", suspended, "var(--warning)", "Users can't operate the workspace"],
              ["Archived", archived, "var(--fg-subtle)", "No longer in use"],
            ].map(([label, count, color, hint]) => (
              <div key={label as string} className="flex items-center justify-between">
                <span className="flex items-center gap-2.5">
                  <span className="size-2.5 rounded-full" style={{ background: color as string }} />
                  <span>
                    <span className="block text-sm font-medium text-fg">{label}</span>
                    <span className="block text-xs text-fg-subtle">{hint}</span>
                  </span>
                </span>
                <span className="font-display text-xl font-bold text-fg">{count}</span>
              </div>
            ))}
          </div>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader
            title="Most active businesses"
            description="Conversations and leads per tenant"
            action={
              <Link
                href="/admin/businesses"
                className="flex items-center gap-1 text-xs font-semibold text-brand-ink hover:underline"
              >
                All businesses <ArrowRight className="size-3.5" />
              </Link>
            }
          />
          <ul className="space-y-3 p-5">
            {query.isPending
              ? Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-10" />)
              : top.map((b, i) => {
                  const value = b.conversations + b.leads;
                  return (
                    <li key={b.id}>
                      <Link
                        href={`/admin/businesses/${b.id}`}
                        className="group flex items-center gap-3"
                      >
                        <TenantAvatar name={b.name} className="size-9 rounded-lg text-xs" />
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center justify-between gap-3 text-sm">
                            <span className="truncate font-medium text-fg group-hover:text-brand-ink">
                              {b.name}
                            </span>
                            <span className="shrink-0 tabular-nums text-fg-muted">
                              {b.conversations} chats · {b.leads} leads
                            </span>
                          </span>
                          <span className="mt-1.5 block h-2 overflow-hidden rounded-full bg-surface-2">
                            <motion.span
                              initial={{ width: 0 }}
                              animate={{ width: `${Math.max(3, (value / topMax) * 100)}%` }}
                              transition={{ duration: 0.7, delay: i * 0.06 }}
                              className="bg-gradient-brand block h-full rounded-full"
                            />
                          </span>
                        </span>
                      </Link>
                    </li>
                  );
                })}
          </ul>
        </Card>
      </div>

      <PendingRequestsCard />

      <Card>
        <CardHeader
          title="Tenant lifecycle"
          description="How a business goes from sign-up to live on Camluk"
        />
        <div className="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-5">
          {LIFECYCLE.map((step, i) => {
            const Icon = step.icon;
            return (
              <motion.div
                key={step.title}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.1 + i * 0.07 }}
                className="relative rounded-2xl border border-line bg-surface-2/50 p-4"
              >
                <span className="flex items-center justify-between">
                  <span className="flex size-9 items-center justify-center rounded-xl bg-brand-soft text-brand-ink">
                    <Icon className="size-4" />
                  </span>
                  <span className="text-xs font-bold text-fg-subtle">0{i + 1}</span>
                </span>
                <p className="mt-3 text-sm font-semibold text-fg">{step.title}</p>
                <p className="mt-0.5 text-xs text-fg-muted">{step.body}</p>
                {i < LIFECYCLE.length - 1 && (
                  <ArrowRight className="absolute -right-3.5 top-1/2 z-10 hidden size-5 -translate-y-1/2 rounded-full bg-surface p-0.5 text-fg-subtle lg:block" />
                )}
              </motion.div>
            );
          })}
        </div>
      </Card>

      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-fg">Businesses</h2>
            <p className="text-sm text-fg-muted">The latest tenants on the platform.</p>
          </div>
          <div className="flex gap-2">
            <ButtonLink href="/admin/businesses" variant="outline" size="sm">
              <Settings2 className="size-3.5" /> Manage all
            </ButtonLink>
          </div>
        </div>
        {query.isPending ? (
          <Skeleton className="h-64 rounded-2xl" />
        ) : (
          <BusinessTable businesses={businesses} limit={6} />
        )}
      </section>
    </div>
  );
}
