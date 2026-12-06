"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";
import { errorMessage } from "@/lib/query";
import LogoutButton from "@/components/logout-button";

type Business = {
  id: string;
  name: string;
  slug: string;
  status: "active" | "suspended" | "archived";
  created_at: string;
  members: number;
  customers: number;
  leads: number;
  conversations: number;
  services: number;
};
type PlatformMe = { userId: string; role: "super_admin" | "support_admin" };
function formatDate(value: string) {
  return new Date(value).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export default function PlatformAdminPage() {
  const query = useQuery({
    queryKey: ["platform", "overview"],
    queryFn: async () => {
      const [identity, data] = await Promise.all([
        apiFetch<PlatformMe>("/api/platform/me"),
        apiFetch<{ businesses: Business[] }>("/api/platform/businesses"),
      ]);
      return { me: identity, businesses: data.businesses ?? [] };
    },
  });
  const me = query.data?.me ?? null;
  const businesses = query.data?.businesses ?? [];
  const loading = query.isFetching;
  const error = query.error ? errorMessage(query.error, "Unable to load platform data.") : "";
  const totals = businesses.reduce(
    (acc, b) => ({
      customers: acc.customers + b.customers,
      leads: acc.leads + b.leads,
      conversations: acc.conversations + b.conversations,
      members: acc.members + b.members,
    }),
    { customers: 0, leads: 0, conversations: 0, members: 0 },
  );
  return (
    <div>
      <header className="border-b border-line bg-surface/80 px-5 py-5 sm:px-8">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-info">
              Camluk Platform
            </p>
            <h1 className="mt-1 text-2xl font-bold">Platform Control Centre</h1>
            <p className="mt-1 text-sm text-fg-muted">
              Manage the Camluk SaaS platform and its businesses.
            </p>
          </div>
          <div className="flex items-center gap-3">
            {me && (
              <span className="rounded-full border border-info/20 bg-info/10 px-3 py-2 text-xs text-info">
                {me.role.replace("_", " ")}
              </span>
            )}
            <Link
              href="/dashboard"
              className="rounded-lg border border-line-strong px-4 py-2 text-sm text-fg-soft hover:bg-surface-2"
            >
              Business app
            </Link>
            <LogoutButton compact />
          </div>
        </div>
      </header>
      <div className="mx-auto max-w-7xl p-5 sm:p-8">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold">Platform overview</h2>
            <p className="mt-1 text-sm text-fg-muted">
              Businesses are isolated tenants. Create and manage them from this layer.
            </p>
          </div>
          <div className="flex gap-3">
            <button
              onClick={() => void query.refetch()}
              disabled={loading}
              className="rounded-lg border border-line-strong px-4 py-2 text-sm text-fg-soft hover:bg-surface-2 disabled:opacity-50"
            >
              {loading ? "Refreshing..." : "Refresh"}
            </button>
            <Link
              href="/admin/businesses/new"
              className="rounded-lg bg-brand px-4 py-2 text-sm font-medium text-brand-fg hover:bg-brand-hover"
            >
              + Create Business
            </Link>
          </div>
        </div>
        {error && (
          <div className="mb-6 rounded-xl border border-danger/20 bg-danger/10 p-4 text-sm text-danger">
            {error}
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ["Businesses", businesses.length, "Tenants on the platform"],
            ["Members", totals.members, "Business memberships"],
            ["Customers", totals.customers, "Across all businesses"],
            ["Conversations", totals.conversations, "Across all businesses"],
          ].map(([label, value, description]) => (
            <div
              key={String(label)}
              className="rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)] p-5"
            >
              <p className="text-sm text-fg-muted">{label}</p>
              <p className="mt-3 text-3xl font-bold">{loading ? "—" : value}</p>
              <p className="mt-2 text-xs text-fg-subtle">{description}</p>
            </div>
          ))}
        </div>
        <section className="mt-8 overflow-hidden rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)]">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line p-6">
            <div>
              <h2 className="font-semibold">Businesses</h2>
              <p className="mt-1 text-sm text-fg-muted">
                Every tenant currently stored in the platform.
              </p>
            </div>
            <span className="rounded-lg bg-bg px-3 py-2 text-xs text-fg-muted">
              {businesses.length} total
            </span>
          </div>
          {loading ? (
            <div className="space-y-3 p-6">
              <div className="h-20 animate-pulse rounded-lg bg-bg" />
              <div className="h-20 animate-pulse rounded-lg bg-bg" />
            </div>
          ) : businesses.length === 0 ? (
            <div className="p-10 text-center text-sm text-fg-muted">
              No businesses exist yet. Use Create Business to onboard the first tenant.
            </div>
          ) : (
            <div className="divide-y divide-line">
              {businesses.map((business) => (
                <div
                  key={business.id}
                  className="grid gap-5 p-6 md:grid-cols-[1fr_auto] md:items-center"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-3">
                      <h3 className="font-semibold">{business.name}</h3>
                      <span
                        className={`rounded-full px-2 py-1 text-xs ${business.status === "active" ? "bg-success/10 text-success" : "bg-warning/10 text-warning"}`}
                      >
                        {business.status}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-fg-subtle">
                      /{business.slug} · Created {formatDate(business.created_at)}
                    </p>
                    <div className="mt-4 flex flex-wrap gap-2 text-xs text-fg-muted">
                      <span className="rounded-lg bg-bg px-3 py-2">{business.members} members</span>
                      <span className="rounded-lg bg-bg px-3 py-2">
                        {business.customers} customers
                      </span>
                      <span className="rounded-lg bg-bg px-3 py-2">{business.leads} leads</span>
                      <span className="rounded-lg bg-bg px-3 py-2">
                        {business.conversations} conversations
                      </span>
                      <span className="rounded-lg bg-bg px-3 py-2">
                        {business.services} services
                      </span>
                    </div>
                  </div>
                  <Link
                    href={`/admin/businesses/${business.id}`}
                    className="rounded-lg border border-line-strong px-4 py-2 text-center text-sm text-fg-soft hover:bg-surface-2"
                  >
                    Manage
                  </Link>
                </div>
              ))}
            </div>
          )}
        </section>
        <div className="mt-6 rounded-xl border border-dashed border-info/30 bg-info/5 p-5 text-sm text-info">
          <strong>Platform lifecycle:</strong> Platform Admin → Create Business → Owner membership →
          isolated Business Workspace → customers, leads, services, conversations, automation and
          WhatsApp.
        </div>
      </div>
    </div>
  );
}
