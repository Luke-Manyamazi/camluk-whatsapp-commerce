"use client";

import Link from "next/link";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "next/navigation";
import { apiFetch } from "@/lib/api";
import { errorMessage } from "@/lib/query";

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
};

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
  const loading = query.isPending;
  const [actionError, setActionError] = useState("");
  const error =
    actionError || (query.error ? errorMessage(query.error, "Unable to load business.") : "");
  const [actionLoading, setActionLoading] = useState(false);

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
    } catch (err) {
      setActionError(errorMessage(err, "Unable to update business."));
    } finally {
      setActionLoading(false);
    }
  }

  if (loading)
    return <main className="min-h-screen bg-bg p-8 text-fg-muted">Loading business...</main>;
  if (!business)
    return (
      <main className="min-h-screen bg-bg p-8 text-danger">{error || "Business not found."}</main>
    );
  const owner = business.members.find((member) => member.role === "owner");
  const statusClass =
    business.status === "active"
      ? "bg-success/10 text-success border-success/20"
      : business.status === "suspended"
        ? "bg-warning/10 text-warning border-warning/20"
        : "bg-danger/10 text-danger border-danger/20";
  const areas = [
    ["Customers", business.customers, "/customers"],
    ["Leads", business.leads, "/leads"],
    ["Conversations", business.conversations, "/conversations"],
    ["Services", business.services, "/services"],
  ] as const;

  return (
    <main className="min-h-screen bg-bg text-fg">
      <header className="border-b border-line bg-surface/80 px-5 py-5 sm:px-8">
        <div className="mx-auto max-w-6xl">
          <Link href="/admin" className="text-xs text-fg-muted hover:text-fg">
            ← Platform Control Centre
          </Link>
          <div className="mt-5 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-info">Business</p>
              <h1 className="mt-1 text-2xl font-bold">{business.name}</h1>
              <p className="mt-1 text-sm text-fg-muted">/{business.slug}</p>
            </div>
            <span
              className={`rounded-full border px-3 py-2 text-xs font-medium capitalize ${statusClass}`}
            >
              {business.status}
            </span>
          </div>
        </div>
      </header>
      <div className="mx-auto max-w-6xl p-5 sm:p-8">
        {error && (
          <div className="mb-6 rounded-lg border border-danger/20 bg-danger/10 p-4 text-sm text-danger">
            {error}
          </div>
        )}
        <div className="mb-6 flex flex-wrap gap-3">
          <Link
            href={`/admin/businesses/${id}/onboarding`}
            className="rounded-lg bg-emerald-400 px-4 py-2 text-sm font-semibold text-brand-fg hover:bg-emerald-300"
          >
            Business Onboarding →
          </Link>
          <Link
            href="/dashboard"
            className="rounded-lg bg-brand px-4 py-2 text-sm font-medium text-brand-fg hover:bg-brand-hover"
          >
            Open Business Workspace →
          </Link>
          <Link
            href={`/admin/businesses/${id}/configuration`}
            className="rounded-lg border border-info/30 bg-info/5 px-4 py-2 text-sm text-info hover:bg-info/10"
          >
            Camluk Configuration →
          </Link>
        </div>

        <section className="rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)] p-6">
          <h2 className="font-semibold">Overview</h2>
          <p className="mt-1 text-sm text-fg-muted">Tenant usage and operational areas.</p>
          <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {[
              ["Members", business.member_count],
              ["Customers", business.customers],
              ["Leads", business.leads],
              ["Conversations", business.conversations],
              ["Services", business.services],
            ].map(([label, value]) => (
              <div key={String(label)} className="rounded-xl border border-line bg-bg p-5">
                <p className="text-sm text-fg-muted">{label}</p>
                <p className="mt-3 text-2xl font-bold">{value}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="mt-6 rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)] p-6">
          <h2 className="font-semibold">Business Information</h2>
          <div className="mt-5 grid gap-5 sm:grid-cols-2">
            <div>
              <p className="text-xs uppercase tracking-wider text-fg-subtle">Business name</p>
              <p className="mt-1 text-sm">{business.name}</p>
            </div>
            <div>
              <p className="text-xs uppercase tracking-wider text-fg-subtle">Slug</p>
              <p className="mt-1 text-sm">/{business.slug}</p>
            </div>
            <div>
              <p className="text-xs uppercase tracking-wider text-fg-subtle">Business ID</p>
              <p className="mt-1 break-all text-sm text-fg-soft">{business.id}</p>
            </div>
            <div>
              <p className="text-xs uppercase tracking-wider text-fg-subtle">Created</p>
              <p className="mt-1 text-sm">{new Date(business.created_at).toLocaleDateString()}</p>
            </div>
            <div>
              <p className="text-xs uppercase tracking-wider text-fg-subtle">Owner</p>
              <p className="mt-1 text-sm">{owner?.email || owner?.user_id || "Not assigned"}</p>
            </div>
          </div>
        </section>

        <section className="mt-6 rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)] p-6">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="font-semibold">Team & Access</h2>
              <p className="mt-1 text-sm text-fg-muted">
                Users currently assigned to this business.
              </p>
            </div>
            <button
              disabled
              className="rounded-lg border border-line-strong px-4 py-2 text-sm text-fg-subtle"
            >
              + Add Member — coming soon
            </button>
          </div>
          <div className="mt-5 space-y-3">
            {business.members.map((member) => (
              <div
                key={member.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-bg p-4"
              >
                <div>
                  <p className="text-sm font-medium">{member.email || member.user_id}</p>
                  <p className="mt-1 text-xs capitalize text-fg-subtle">{member.role}</p>
                </div>
                <span className="text-xs text-fg-subtle">
                  Joined {new Date(member.created_at).toLocaleDateString()}
                </span>
              </div>
            ))}
          </div>
        </section>

        <section className="mt-6 rounded-xl border border-info/20 bg-info/5 p-6">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-info">
                Camluk-managed configuration
              </p>
              <h2 className="mt-1 font-semibold">Technical setup stays with Camluk</h2>
              <p className="mt-1 max-w-2xl text-sm text-fg-muted">
                Manage automation rules, WhatsApp Business channels and protected integration
                credentials from the platform side. Business users see only the simple workspace
                controls.
              </p>
            </div>
            <Link
              href={`/admin/businesses/${id}/configuration`}
              className="shrink-0 rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-brand-fg"
            >
              Manage configuration →
            </Link>
          </div>
        </section>

        <section className="mt-6 rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)] p-6">
          <h2 className="font-semibold">Workspace</h2>
          <p className="mt-1 text-sm text-fg-muted">Operational areas for this tenant.</p>
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            {areas.map(([label, count, path]) => (
              <Link
                key={label}
                href={path}
                className="flex items-center justify-between rounded-lg border border-line bg-bg p-4 hover:border-line-strong"
              >
                <span className="text-sm">{label}</span>
                <span className="text-sm text-fg-muted">{count} · View →</span>
              </Link>
            ))}
          </div>
        </section>

        <section className="mt-6 rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)] p-6">
          <h2 className="font-semibold">Business Lifecycle</h2>
          <p className="mt-1 text-sm text-fg-muted">
            Platform controls apply to the tenant; operational data remains inside the business
            workspace.
          </p>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <span
              className={`rounded-full border px-3 py-2 text-xs font-medium capitalize ${statusClass}`}
            >
              Status: {business.status}
            </span>
            {business.status !== "archived" && (
              <button
                disabled={actionLoading}
                onClick={() =>
                  void setStatus(business.status === "active" ? "suspended" : "active")
                }
                className="rounded-lg border border-line-strong px-4 py-2 text-sm text-fg-soft hover:bg-surface-2 disabled:opacity-50"
              >
                {actionLoading
                  ? "Updating..."
                  : business.status === "active"
                    ? "Suspend Business"
                    : "Reactivate Business"}
              </button>
            )}
          </div>
        </section>
        <section className="mt-6 rounded-xl border border-danger/30/60 bg-red-950/10 p-6">
          <h2 className="font-semibold text-danger">Danger Zone</h2>
          <p className="mt-1 text-sm text-fg-muted">
            Archive this tenant when it should no longer be available for normal business use.
          </p>
          {business.status !== "archived" ? (
            <button
              disabled={actionLoading}
              onClick={() => void setStatus("archived")}
              className="mt-5 rounded-lg border border-danger/30 px-4 py-2 text-sm text-danger hover:bg-red-950/40 disabled:opacity-50"
            >
              Archive Business
            </button>
          ) : (
            <p className="mt-5 text-sm font-medium text-danger">This business is archived.</p>
          )}
        </section>
      </div>
    </main>
  );
}
