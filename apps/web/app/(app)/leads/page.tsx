"use client";

import { SERVICE_CATEGORY_OPTIONS, serviceCategoryLabel } from "@/lib/service-categories";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { apiFetch } from "@/lib/api";

type Lead = {
  id: string;
  customerId: string;
  customerName: string;
  phone: string;
  email: string;
  serviceCategory: string | null;
  status: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
};
type Pagination = { page: number; limit: number; total: number; totalPages: number };
type Summary = {
  total: number;
  new: number;
  contacted: number;
  qualified: number;
  converted: number;
  lost: number;
};
const formatServiceCategory = serviceCategoryLabel;
function statusClasses(status: string) {
  switch (status) {
    case "new":
      return "bg-info/10 text-info border-info/20";
    case "contacted":
      return "bg-warning/10 text-warning border-warning/20";
    case "qualified":
      return "bg-violet/10 text-violet border-purple-500/20";
    case "converted":
      return "bg-success/10 text-success border-success/20";
    case "lost":
      return "bg-danger/10 text-danger border-danger/20";
    default:
      return "bg-surface-2 text-fg-muted border-line";
  }
}
function formatStatus(status: string) {
  return status.charAt(0).toUpperCase() + status.slice(1);
}

export default function LeadsPage() {
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("");
  const [service, setService] = useState("");
  const services = SERVICE_CATEGORY_OPTIONS;
  const query = useQuery({
    queryKey: ["leads", "list", { page, status, service }],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), limit: "5" });
      if (status) params.set("status", status);
      if (service) params.set("service", service);
      return apiFetch<{ leads: Lead[]; pagination: Pagination; summary: Summary }>(
        `/api/leads?${params}`,
      );
    },
  });
  const leads = query.data?.leads ?? [];
  const pagination: Pagination = query.data?.pagination ?? {
    page: 1,
    limit: 5,
    total: 0,
    totalPages: 0,
  };
  const summary: Summary = query.data?.summary ?? {
    total: 0,
    new: 0,
    contacted: 0,
    qualified: 0,
    converted: 0,
    lost: 0,
  };
  const loading = query.isPending;
  const error = query.isError ? "Unable to load leads. Please try again." : "";
  function updateFilter(setter: (value: string) => void, value: string) {
    setPage(1);
    setter(value);
  }

  return (
    <div>
      <div>
        <section className="flex-1">
          <header className="px-4 pt-6 md:px-8 md:pt-8">
            <h1 className="text-2xl font-bold text-fg md:text-[28px]">Leads</h1>
            <p className="mt-1 text-sm text-fg-muted">
              Track and manage potential customers generated from conversations.
            </p>
          </header>
          <div className="p-4 md:p-8">
            <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
              <div>
                <h2 className="text-lg font-semibold">Lead pipeline</h2>
                <p className="mt-1 text-sm text-fg-muted">5 leads per page.</p>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row">
                <select
                  value={status}
                  onChange={(e) => updateFilter(setStatus, e.target.value)}
                  className="rounded-lg border border-line-strong bg-surface px-4 py-2 text-sm text-fg-soft outline-none"
                >
                  <option value="">All statuses</option>
                  <option value="new">New</option>
                  <option value="contacted">Contacted</option>
                  <option value="qualified">Qualified</option>
                  <option value="converted">Converted</option>
                  <option value="lost">Lost</option>
                </select>
                <select
                  value={service}
                  onChange={(e) => updateFilter(setService, e.target.value)}
                  className="rounded-lg border border-line-strong bg-surface px-4 py-2 text-sm text-fg-soft outline-none"
                >
                  <option value="">All services</option>
                  {services.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              {[
                ["Total Leads", summary.total],
                ["New", summary.new],
                ["Contacted", summary.contacted],
                ["Qualified", summary.qualified],
                ["Converted", summary.converted],
              ].map(([label, value]) => (
                <div
                  key={String(label)}
                  className="rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)] p-5"
                >
                  <p className="text-sm text-fg-muted">{label}</p>
                  <p className="mt-2 text-2xl font-semibold">{value}</p>
                </div>
              ))}
            </div>
            {loading ? (
              <div className="rounded-xl border border-dashed border-line-strong bg-surface p-10 text-center text-sm text-fg-muted">
                Loading leads...
              </div>
            ) : error ? (
              <div className="rounded-xl border border-danger/30 bg-danger/10 p-10 text-center text-sm text-danger">
                {error}
              </div>
            ) : leads.length === 0 ? (
              <div className="rounded-xl border border-dashed border-line-strong bg-surface p-10 text-center text-sm text-fg-muted">
                No leads match the selected filters.
              </div>
            ) : (
              <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)]">
                <div className="overflow-x-auto">
                  <table className="w-full text-left">
                    <thead className="border-b border-line bg-bg/50">
                      <tr>
                        <th className="px-6 py-4 text-xs font-medium uppercase tracking-wide text-fg-muted">
                          Customer
                        </th>
                        <th className="px-6 py-4 text-xs font-medium uppercase tracking-wide text-fg-muted">
                          Service
                        </th>
                        <th className="px-6 py-4 text-xs font-medium uppercase tracking-wide text-fg-muted">
                          Status
                        </th>
                        <th className="px-6 py-4 text-xs font-medium uppercase tracking-wide text-fg-muted">
                          Notes
                        </th>
                        <th className="px-6 py-4 text-xs font-medium uppercase tracking-wide text-fg-muted">
                          Created
                        </th>
                        <th className="px-6 py-4 text-xs font-medium uppercase tracking-wide text-fg-muted">
                          Action
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {leads.map((lead) => (
                        <tr
                          key={lead.id}
                          className="border-b border-line last:border-0 hover:bg-surface-2/30"
                        >
                          <td className="px-6 py-4">
                            <p className="font-medium text-fg">{lead.customerName}</p>
                            <p className="mt-1 text-xs text-fg-subtle">{lead.phone}</p>
                          </td>
                          <td className="px-6 py-4 text-sm text-fg-soft">
                            {formatServiceCategory(lead.serviceCategory)}
                          </td>
                          <td className="px-6 py-4">
                            <span
                              className={`inline-flex rounded-full border px-3 py-1 text-xs font-medium ${statusClasses(lead.status)}`}
                            >
                              {formatStatus(lead.status)}
                            </span>
                          </td>
                          <td className="max-w-xs px-6 py-4 text-sm text-fg-muted">
                            <p className="truncate">{lead.notes || "—"}</p>
                          </td>
                          <td className="px-6 py-4 text-sm text-fg-muted">
                            {new Date(lead.createdAt).toLocaleDateString()}
                          </td>
                          <td className="px-6 py-4">
                            <Link
                              href={`/leads/${lead.id}`}
                              className="inline-flex rounded-lg border border-line-strong px-3 py-2 text-xs font-medium text-fg hover:bg-surface-2"
                            >
                              Open
                            </Link>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
            {!loading && !error && pagination.totalPages > 1 && (
              <div className="mt-5 flex items-center justify-between rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)] px-4 py-3">
                <p className="text-xs text-fg-subtle">
                  Page {pagination.page} of {pagination.totalPages} · {pagination.total} matching
                </p>
                <div className="flex gap-2">
                  <button
                    disabled={page === 1}
                    onClick={() => setPage((p) => p - 1)}
                    className="rounded-lg border border-line-strong px-3 py-2 text-xs disabled:opacity-40"
                  >
                    Previous
                  </button>
                  <button
                    disabled={page >= pagination.totalPages}
                    onClick={() => setPage((p) => p + 1)}
                    className="rounded-lg border border-line-strong px-3 py-2 text-xs disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
