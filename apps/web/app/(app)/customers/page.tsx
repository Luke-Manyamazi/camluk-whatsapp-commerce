"use client";

import Link from "next/link";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";

type Customer = {
  id: string;
  name: string;
  phone: string;
  email: string;
  conversationCount: number;
  leadCount: number;
  latestConversation: string | null;
  createdAt: string;
  updatedAt: string;
};
type Pagination = { page: number; limit: number; total: number; totalPages: number };

function formatDate(date: string | null) {
  return date ? new Date(date).toLocaleString() : "No activity";
}

export default function CustomersPage() {
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const query = useQuery({
    queryKey: ["customers", "list", { page, search }],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), limit: "5" });
      if (search) params.set("search", search);
      return apiFetch<{ customers: Customer[]; pagination: Pagination }>(
        `/api/customers?${params}`,
      );
    },
  });
  const customers = query.data?.customers ?? [];
  const pagination: Pagination = query.data?.pagination ?? {
    page: 1,
    limit: 5,
    total: 0,
    totalPages: 0,
  };
  const loading = query.isPending;
  const error = query.isError ? "Unable to load customers. Please try again." : "";
  const loadCustomers = () => void query.refetch();

  function applySearch(event: React.FormEvent) {
    event.preventDefault();
    setPage(1);
    setSearch(searchInput.trim());
  }

  return (
    <div>
      <div>
        <section className="flex-1">
          <header className="px-4 pt-6 md:px-8 md:pt-8">
            <h1 className="text-2xl font-bold text-fg md:text-[28px]">Customers</h1>
            <p className="mt-1 text-sm text-fg-muted">
              Manage customers and their WhatsApp activity.
            </p>
          </header>
          <div className="p-4 md:p-8">
            <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h2 className="text-lg font-semibold">Customer overview</h2>
                <p className="mt-1 text-sm text-fg-muted">Showing 5 customers per page.</p>
              </div>
              <form onSubmit={applySearch} className="flex gap-2">
                <input
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search name, phone or email"
                  className="w-full rounded-lg border border-line-strong bg-surface px-4 py-2 text-sm outline-none placeholder:text-fg-subtle focus:border-brand sm:w-72"
                />
                <button className="rounded-lg border border-line-strong bg-surface-2 px-4 py-2 text-sm hover:bg-surface-3">
                  Search
                </button>
              </form>
            </div>
            <div className="mb-8 grid gap-4 sm:grid-cols-1">
              <div className="rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)] p-5">
                <p className="text-sm text-fg-muted">Total Customers</p>
                <p className="mt-3 text-3xl font-bold">{pagination.total}</p>
                <p className="mt-1 text-xs text-fg-subtle">
                  {search ? "Matching the current search" : "Across this business"}
                </p>
              </div>
            </div>
            {loading ? (
              <div className="rounded-xl border border-dashed border-line-strong bg-surface p-10 text-center text-sm text-fg-muted">
                Loading customers...
              </div>
            ) : error ? (
              <div className="rounded-xl border border-danger/30 bg-danger/10 p-10 text-center text-sm text-danger">
                {error}
                <button onClick={loadCustomers} className="ml-3 underline">
                  Retry
                </button>
              </div>
            ) : customers.length === 0 ? (
              <div className="rounded-xl border border-dashed border-line-strong bg-surface p-10 text-center text-sm text-fg-muted">
                {search ? `No customers match “${search}”.` : "No customers yet."}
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
                          Contact
                        </th>
                        <th className="px-6 py-4 text-xs font-medium uppercase tracking-wide text-fg-muted">
                          Conversations
                        </th>
                        <th className="px-6 py-4 text-xs font-medium uppercase tracking-wide text-fg-muted">
                          Leads
                        </th>
                        <th className="px-6 py-4 text-xs font-medium uppercase tracking-wide text-fg-muted">
                          Last Activity
                        </th>
                        <th className="px-6 py-4 text-xs font-medium uppercase tracking-wide text-fg-muted">
                          Action
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {customers.map((customer) => (
                        <tr
                          key={customer.id}
                          className="border-b border-line last:border-0 hover:bg-surface-2/30"
                        >
                          <td className="px-6 py-4">
                            <p className="font-medium text-fg">{customer.name}</p>
                            <p className="mt-1 text-xs text-fg-subtle">
                              Added {new Date(customer.createdAt).toLocaleDateString()}
                            </p>
                          </td>
                          <td className="px-6 py-4">
                            <p className="text-sm text-fg-soft">{customer.phone}</p>
                            <p className="mt-1 text-xs text-fg-subtle">
                              {customer.email || "No email"}
                            </p>
                          </td>
                          <td className="px-6 py-4">{customer.conversationCount}</td>
                          <td className="px-6 py-4">{customer.leadCount}</td>
                          <td className="px-6 py-4 text-sm text-fg-muted">
                            {formatDate(customer.latestConversation)}
                          </td>
                          <td className="px-6 py-4">
                            <Link
                              href={`/customers/${customer.id}`}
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
                  Page {pagination.page} of {pagination.totalPages} · {pagination.total} total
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
