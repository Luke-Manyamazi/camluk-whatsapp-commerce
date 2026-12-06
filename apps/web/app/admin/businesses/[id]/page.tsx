"use client";

import Link from "next/link";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "next/navigation";
import { motion } from "motion/react";
import {
  Archive,
  ArrowUpRight,
  ClipboardCheck,
  Copy,
  MessagesSquare,
  Package,
  PauseCircle,
  PlayCircle,
  Target,
  UserPlus,
  Users,
  Wrench,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { errorMessage } from "@/lib/query";
import BusinessHeader from "@/components/admin/business-header";
import BusinessProfileCard from "@/components/admin/business-profile-card";
import type { BusinessProfile } from "@/components/admin/profile-fields";
import { formatDay } from "@/components/admin/tenant";
import { Badge } from "@/components/ui/badge";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { StatCard } from "@/components/ui/stat-card";

type Member = {
  id: string;
  user_id: string;
  role: string;
  email: string | null;
  created_at: string;
};
type Business = {
  id: string;
  name: string;
  slug: string;
  status: string;
  created_at: string;
  member_count: number;
  customers: number;
  leads: number;
  conversations: number;
  services: number;
  whatsappChannels?: number;
  members: Member[];
} & Partial<Record<keyof BusinessProfile, string | null>>;

const ROLE_TONE = { owner: "brand", admin: "violet", member: "neutral" } as const;

export default function BusinessAdminPage() {
  const { id } = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const queryKey = ["platform", "business", id];
  const query = useQuery({
    queryKey,
    queryFn: async () =>
      (await apiFetch<{ business: Business }>(`/api/platform/businesses/${id}`)).business,
  });
  const business = query.data ?? null;
  const [actionError, setActionError] = useState("");
  const [actionLoading, setActionLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  async function setStatus(status: string) {
    const message =
      status === "archived"
        ? "Archive this business? This will prevent normal business use."
        : status === "suspended"
          ? "Suspend this business? Business users will no longer be able to operate the workspace."
          : "Reactivate this business?";
    if (!window.confirm(message)) return;
    try {
      setActionLoading(true);
      setActionError("");
      const result = await apiFetch<{ business: Business }>(`/api/platform/businesses/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      queryClient.setQueryData<Business>(queryKey, (current) =>
        current ? { ...current, ...result.business } : current,
      );
      void queryClient.invalidateQueries({ queryKey: ["platform", "overview"] });
    } catch (err) {
      setActionError(errorMessage(err, "Unable to update business."));
    } finally {
      setActionLoading(false);
    }
  }

  const owner = business?.members.find((member) => member.role === "owner");

  return (
    <div className="space-y-6 p-4 md:p-8">
      <BusinessHeader
        id={id}
        actions={
          <>
            <ButtonLink href={`/admin/businesses/${id}/onboarding`} variant="outline">
              <ClipboardCheck className="size-4" /> Onboarding
            </ButtonLink>
            <ButtonLink href={`/admin/businesses/${id}/configuration`}>
              <Wrench className="size-4" /> Configuration
            </ButtonLink>
          </>
        }
      />

      {(actionError || query.isError) && (
        <Card className="border-danger/30 p-4 text-sm text-danger">
          {actionError || errorMessage(query.error, "Unable to load business.")}
        </Card>
      )}

      {query.isPending ? (
        <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-[130px] rounded-2xl" />
          ))}
        </div>
      ) : business ? (
        <>
          <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
            <StatCard
              index={0}
              label="Customers"
              value={business.customers}
              hint="In this workspace"
              icon={Users}
              accent="success"
            />
            <StatCard
              index={1}
              label="Leads"
              value={business.leads}
              hint="Service requests"
              icon={Target}
              accent="brand"
            />
            <StatCard
              index={2}
              label="Conversations"
              value={business.conversations}
              hint="WhatsApp chats"
              icon={MessagesSquare}
              accent="info"
            />
            <StatCard
              index={3}
              label="Services"
              value={business.services}
              hint={`${business.whatsappChannels ?? 0} WhatsApp channel(s)`}
              icon={Package}
              accent="violet"
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader
                title="Team & access"
                description={`${business.member_count} member${business.member_count === 1 ? "" : "s"} with access to this workspace`}
                action={
                  <Button variant="outline" size="sm" disabled title="Coming soon">
                    <UserPlus className="size-3.5" /> Add member
                  </Button>
                }
              />
              <ul className="divide-y divide-line px-5 pb-2 pt-3">
                {business.members.map((member, i) => (
                  <motion.li
                    key={member.id}
                    initial={{ opacity: 0, x: -6 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: i * 0.05 }}
                    className="flex flex-wrap items-center justify-between gap-3 py-3"
                  >
                    <span className="flex items-center gap-3">
                      <span className="flex size-9 items-center justify-center rounded-full bg-brand-soft font-display text-sm font-bold text-brand-ink">
                        {(member.email ?? member.user_id).slice(0, 1).toUpperCase()}
                      </span>
                      <span>
                        <span className="block text-sm font-medium text-fg">
                          {member.email || member.user_id}
                        </span>
                        <span className="block text-xs text-fg-subtle">
                          Joined {formatDay(member.created_at)}
                        </span>
                      </span>
                    </span>
                    <Badge
                      tone={ROLE_TONE[member.role as keyof typeof ROLE_TONE] ?? "neutral"}
                      className="capitalize"
                    >
                      {member.role}
                    </Badge>
                  </motion.li>
                ))}
              </ul>
            </Card>

            <Card>
              <CardHeader title="Details" />
              <dl className="space-y-4 p-5 text-sm">
                {[
                  ["Owner", owner?.email || owner?.user_id || "Not assigned"],
                  ["Slug", `/${business.slug}`],
                  ["Created", formatDay(business.created_at)],
                ].map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-xs font-semibold uppercase tracking-wider text-fg-subtle">
                      {label}
                    </dt>
                    <dd className="mt-1 text-fg">{value}</dd>
                  </div>
                ))}
                <div>
                  <dt className="text-xs font-semibold uppercase tracking-wider text-fg-subtle">
                    Business ID
                  </dt>
                  <dd className="mt-1 flex items-center gap-2">
                    <code className="truncate rounded-lg bg-surface-2 px-2 py-1 font-mono text-xs text-fg-soft">
                      {business.id}
                    </code>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(business.id);
                        setCopied(true);
                        setTimeout(() => setCopied(false), 1500);
                      }}
                      className="rounded-lg p-1.5 text-fg-subtle transition hover:bg-surface-2 hover:text-fg"
                      aria-label="Copy business ID"
                    >
                      <Copy className="size-3.5" />
                    </button>
                    {copied && <span className="text-xs text-success">Copied</span>}
                  </dd>
                </div>
              </dl>
            </Card>
          </div>

          <BusinessProfileCard business={business} />

          <Card className="relative overflow-hidden">
            <div className="bg-gradient-brand pointer-events-none absolute -right-16 -top-16 size-48 rounded-full opacity-10 blur-3xl" />
            <div className="relative flex flex-col gap-4 p-5 md:flex-row md:items-center md:justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand-ink">
                  Camluk-managed configuration
                </p>
                <h2 className="mt-1 text-lg font-semibold text-fg">
                  Technical setup stays with Camluk
                </h2>
                <p className="mt-1 max-w-2xl text-sm text-fg-muted">
                  Automation rules, WhatsApp Business channels and protected integration credentials
                  are managed from the platform. Business users only see simple workspace controls.
                </p>
              </div>
              <ButtonLink href={`/admin/businesses/${id}/configuration`} className="shrink-0">
                Manage configuration <ArrowUpRight className="size-4" />
              </ButtonLink>
            </div>
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader
                title="Lifecycle"
                description="Platform controls apply to the whole tenant; its data stays inside the workspace."
              />
              <div className="flex flex-wrap items-center gap-3 p-5">
                <Badge
                  tone={
                    business.status === "active"
                      ? "success"
                      : business.status === "suspended"
                        ? "warning"
                        : "neutral"
                  }
                  dot
                  className="capitalize"
                >
                  {business.status}
                </Badge>
                {business.status !== "archived" && (
                  <Button
                    variant="outline"
                    disabled={actionLoading}
                    onClick={() =>
                      void setStatus(business.status === "active" ? "suspended" : "active")
                    }
                  >
                    {business.status === "active" ? (
                      <PauseCircle className="size-4" />
                    ) : (
                      <PlayCircle className="size-4" />
                    )}
                    {actionLoading
                      ? "Updating…"
                      : business.status === "active"
                        ? "Suspend business"
                        : "Reactivate business"}
                  </Button>
                )}
                <Link
                  href="/dashboard"
                  className="text-sm font-semibold text-brand-ink hover:underline"
                >
                  Open business app →
                </Link>
              </div>
            </Card>
            <Card className="border-danger/25">
              <CardHeader
                title={<span className="text-danger">Danger zone</span>}
                description="Archive this tenant when it should no longer be available for normal business use."
              />
              <div className="p-5">
                {business.status !== "archived" ? (
                  <Button
                    variant="danger"
                    disabled={actionLoading}
                    onClick={() => void setStatus("archived")}
                  >
                    <Archive className="size-4" /> Archive business
                  </Button>
                ) : (
                  <p className="text-sm font-medium text-fg-muted">This business is archived.</p>
                )}
              </div>
            </Card>
          </div>
        </>
      ) : (
        <Card className="p-6 text-sm text-fg-muted">Business not found.</Card>
      )}
    </div>
  );
}
