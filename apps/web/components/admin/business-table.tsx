"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { motion } from "motion/react";
import { ArrowRight, Building2, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { cn } from "@/lib/cn";
import { STATUS_TONE, formatDay, type TenantSummary } from "./tenant";
import { TenantAvatar } from "./tenant-avatar";

const FILTERS = ["all", "active", "suspended", "archived"] as const;

/** Searchable, filterable list of tenants with their activity at a glance. */
export default function BusinessTable({
  businesses,
  limit,
}: {
  businesses: TenantSummary[];
  limit?: number;
}) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("all");
  const maxActivity = Math.max(1, ...businesses.map((b) => b.conversations + b.leads));
  const rows = useMemo(() => {
    const term = search.trim().toLowerCase();
    return businesses
      .filter((b) => filter === "all" || b.status === filter)
      .filter((b) => !term || `${b.name} ${b.slug}`.toLowerCase().includes(term))
      .slice(0, limit ?? Infinity);
  }, [businesses, filter, search, limit]);

  return (
    <div className="overflow-hidden rounded-[var(--radius-card)] border border-line bg-surface shadow-[var(--shadow-card)]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4">
        <div className="flex gap-1 rounded-xl bg-surface-2 p-1">
          {FILTERS.map((value) => {
            const count =
              value === "all"
                ? businesses.length
                : businesses.filter((b) => b.status === value).length;
            return (
              <button
                key={value}
                type="button"
                onClick={() => setFilter(value)}
                className={cn(
                  "relative rounded-lg px-3 py-1.5 text-xs font-semibold capitalize transition",
                  filter === value ? "text-fg" : "text-fg-muted hover:text-fg",
                )}
              >
                {filter === value && (
                  <motion.span
                    layoutId="tenant-filter"
                    className="absolute inset-0 rounded-lg bg-surface shadow-[var(--shadow-card)]"
                  />
                )}
                <span className="relative">
                  {value} <span className="text-fg-subtle">{count}</span>
                </span>
              </button>
            );
          })}
        </div>
        <label className="flex h-9 w-full max-w-xs items-center gap-2 rounded-xl border border-line bg-surface px-3 text-sm focus-within:border-brand">
          <Search className="size-4 text-fg-subtle" />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search businesses…"
            className="flex-1 bg-transparent outline-none"
          />
        </label>
      </div>
      {rows.length === 0 ? (
        <div className="p-6">
          <EmptyState
            icon={Building2}
            title={businesses.length ? "No matching businesses" : "No businesses yet"}
            description={
              businesses.length
                ? "Try another search or filter."
                : "Create the first tenant to get started."
            }
            action={
              !businesses.length && (
                <ButtonLink href="/admin/businesses/new">Create business</ButtonLink>
              )
            }
          />
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs uppercase tracking-wider text-fg-subtle">
              <tr className="border-b border-line">
                <th className="px-5 py-3 font-semibold">Business</th>
                <th className="px-3 py-3 font-semibold">Status</th>
                <th className="px-3 py-3 text-right font-semibold">Members</th>
                <th className="px-3 py-3 text-right font-semibold">Customers</th>
                <th className="px-3 py-3 text-right font-semibold">Leads</th>
                <th className="px-3 py-3 text-right font-semibold">Chats</th>
                <th className="px-3 py-3 font-semibold">Activity</th>
                <th className="px-5 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((b, i) => {
                const activity = ((b.conversations + b.leads) / maxActivity) * 100;
                return (
                  <motion.tr
                    key={b.id}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.03 }}
                    className="group transition hover:bg-surface-2/60"
                  >
                    <td className="px-5 py-3.5">
                      <Link href={`/admin/businesses/${b.id}`} className="flex items-center gap-3">
                        <TenantAvatar name={b.name} />
                        <span className="min-w-0">
                          <span className="block truncate font-semibold text-fg group-hover:text-brand-ink">
                            {b.name}
                          </span>
                          <span className="block text-xs text-fg-subtle">
                            /{b.slug} · {formatDay(b.created_at)}
                          </span>
                        </span>
                      </Link>
                    </td>
                    <td className="px-3 py-3.5">
                      <Badge tone={STATUS_TONE[b.status] ?? "neutral"} dot className="capitalize">
                        {b.status}
                      </Badge>
                    </td>
                    <td className="px-3 py-3.5 text-right tabular-nums text-fg-soft">
                      {b.members}
                    </td>
                    <td className="px-3 py-3.5 text-right tabular-nums text-fg-soft">
                      {b.customers}
                    </td>
                    <td className="px-3 py-3.5 text-right tabular-nums text-fg-soft">{b.leads}</td>
                    <td className="px-3 py-3.5 text-right tabular-nums text-fg-soft">
                      {b.conversations}
                    </td>
                    <td className="px-3 py-3.5">
                      <div className="h-1.5 w-28 overflow-hidden rounded-full bg-surface-2">
                        <motion.div
                          initial={{ width: 0 }}
                          animate={{ width: `${Math.max(activity, 3)}%` }}
                          transition={{ duration: 0.7, delay: 0.1 + i * 0.03 }}
                          className="bg-gradient-brand h-full rounded-full"
                        />
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <Link
                        href={`/admin/businesses/${b.id}`}
                        className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-fg-muted transition hover:bg-surface-2 hover:text-fg"
                      >
                        Manage <ArrowRight className="size-3.5" />
                      </Link>
                    </td>
                  </motion.tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
