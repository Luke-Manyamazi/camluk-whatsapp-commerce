"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { apiFetch } from "@/lib/api";

type Conversation = {
  id: string;
  customerName: string;
  phone: string;
  lastMessage: string;
  status: "open" | "closed" | "human-handoff";
  updatedAt: string;
};
type Pagination = { page: number; limit: number; total: number; totalPages: number };

export default function ConversationsPage() {
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const query = useQuery({
    queryKey: ["conversations", "list", { page, search, status }],
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), limit: "5" });
      if (search) params.set("search", search);
      if (status) params.set("status", status);
      return apiFetch<{ conversations: Conversation[]; pagination: Pagination }>(
        `/api/conversations?${params}`,
      );
    },
  });
  const conversations = query.data?.conversations ?? [];
  const pagination: Pagination = query.data?.pagination ?? {
    page: 1,
    limit: 5,
    total: 0,
    totalPages: 0,
  };
  const loading = query.isPending;
  const error = query.isError;

  function applySearch(event: React.FormEvent) {
    event.preventDefault();
    setPage(1);
    setSearch(searchInput.trim());
  }
  function changeStatus(value: string) {
    setPage(1);
    setStatus(value);
  }
  const getStatusLabel = (value: Conversation["status"]) =>
    value === "open" ? "Open" : value === "human-handoff" ? "Human Handoff" : "Closed";

  return (
    <div>
      <div>
        <section className="flex-1">
          <header className="px-4 pt-6 md:px-8 md:pt-8">
            <h2 className="text-2xl font-bold">Conversations</h2>
            <p className="mt-1 text-sm text-fg-muted">
              Search, filter and manage customer conversations from WhatsApp.
            </p>
          </header>
          <div className="p-4 md:p-8">
            <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
              <div>
                <h3 className="text-lg font-semibold">Customer conversations</h3>
                <p className="mt-1 text-sm text-fg-muted">5 conversations per page.</p>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row">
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
                <select
                  value={status}
                  onChange={(e) => changeStatus(e.target.value)}
                  className="rounded-lg border border-line-strong bg-surface px-4 py-2 text-sm text-fg-soft outline-none"
                >
                  <option value="">All statuses</option>
                  <option value="open">Open</option>
                  <option value="human-handoff">Human handoff</option>
                  <option value="closed">Closed</option>
                </select>
              </div>
            </div>
            {loading && (
              <div className="rounded-xl border border-dashed border-line-strong bg-surface p-10 text-center text-sm text-fg-muted">
                Loading conversations...
              </div>
            )}
            {error && (
              <div className="rounded-xl border border-danger/30 bg-danger/10 p-10 text-center text-sm text-danger">
                Unable to load conversations.{" "}
                <button onClick={() => void query.refetch()} className="underline">
                  Retry
                </button>
              </div>
            )}
            {!loading && !error && conversations.length === 0 && (
              <div className="rounded-xl border border-dashed border-line-strong bg-surface p-10 text-center text-sm text-fg-muted">
                {search || status
                  ? "No conversations match the selected filters."
                  : "No conversations yet."}
              </div>
            )}
            {!loading && !error && conversations.length > 0 && (
              <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)]">
                <div className="overflow-x-auto">
                  <table className="w-full text-left">
                    <thead className="border-b border-line bg-bg/50">
                      <tr>
                        <th className="px-6 py-4 text-xs font-medium uppercase tracking-wide text-fg-subtle">
                          Customer
                        </th>
                        <th className="px-6 py-4 text-xs font-medium uppercase tracking-wide text-fg-subtle">
                          Last message
                        </th>
                        <th className="px-6 py-4 text-xs font-medium uppercase tracking-wide text-fg-subtle">
                          Status
                        </th>
                        <th className="px-6 py-4 text-xs font-medium uppercase tracking-wide text-fg-subtle">
                          Updated
                        </th>
                        <th className="px-6 py-4 text-xs font-medium uppercase tracking-wide text-fg-subtle">
                          Action
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {conversations.map((c) => (
                        <tr key={c.id} className="transition hover:bg-surface-2/40">
                          <td className="px-6 py-5">
                            <p className="font-medium">{c.customerName}</p>
                            <p className="mt-1 text-xs text-fg-subtle">{c.phone}</p>
                          </td>
                          <td className="max-w-md px-6 py-5">
                            <p className="truncate text-sm text-fg-soft">
                              {c.lastMessage || "No messages yet"}
                            </p>
                          </td>
                          <td className="px-6 py-5">
                            <span
                              className={`inline-flex rounded-full px-3 py-1 text-xs font-medium ${c.status === "open" ? "bg-success/10 text-success" : c.status === "human-handoff" ? "bg-warning/10 text-warning" : "bg-surface-2 text-fg-muted"}`}
                            >
                              {getStatusLabel(c.status)}
                            </span>
                          </td>
                          <td className="px-6 py-5 text-sm text-fg-muted">
                            {new Date(c.updatedAt).toLocaleString()}
                          </td>
                          <td className="px-6 py-5">
                            <Link
                              href={`/conversations/${c.id}`}
                              className="inline-flex rounded-lg border border-line-strong px-3 py-2 text-xs font-medium text-fg transition hover:bg-surface-2"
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
                    className="rounded-lg border border-line-strong px-3 py-2 text-xs disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Previous
                  </button>
                  <button
                    disabled={page >= pagination.totalPages}
                    onClick={() => setPage((p) => p + 1)}
                    className="rounded-lg border border-line-strong px-3 py-2 text-xs disabled:cursor-not-allowed disabled:opacity-40"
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
