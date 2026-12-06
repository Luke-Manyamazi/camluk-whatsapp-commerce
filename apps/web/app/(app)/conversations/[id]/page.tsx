"use client";

import Link from "next/link";
import { use, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";
import { errorMessage } from "@/lib/query";

type Conversation = {
  id: string;
  customerId: string;
  customerName: string;
  phone: string;
  email: string;
  tags: string[];
  notes: string;
  lastMessage: string;
  status: "open" | "closed" | "human-handoff";
  updatedAt: string;
  channel: { id: string; name: string; phoneNumberId: string } | null;
  unreadCount: number;
  inboxReadAt?: string | null;
};
type Message = {
  id: string;
  conversationId: string;
  direction: "inbound" | "outbound";
  content: string;
  createdAt: string;
  externalMessageId?: string | null;
  deliveryStatus?: "pending" | "sent" | "delivered" | "read" | "failed" | null;
  deliveryError?: string | null;
};

const statusLabel = (s: Conversation["status"]) =>
  s === "human-handoff" ? "Human Handoff" : s.charAt(0).toUpperCase() + s.slice(1);
const statusClass = (s: Conversation["status"]) =>
  s === "open"
    ? "bg-success/10 text-success"
    : s === "human-handoff"
      ? "bg-warning/10 text-warning"
      : "bg-surface-2 text-fg-muted";
const deliveryLabel = (s: Message["deliveryStatus"]) =>
  s === "pending"
    ? "Sending…"
    : s === "sent"
      ? "Sent"
      : s === "delivered"
        ? "Delivered"
        : s === "read"
          ? "Read"
          : s === "failed"
            ? "Failed"
            : "";
const deliveryClass = (s: Message["deliveryStatus"]) =>
  // Shown on the orange outbound bubble, so contrast comes from weight, not colour.
  s === "failed" ? "font-bold underline" : s === "read" ? "font-semibold" : "";
const formatDate = (value: string) =>
  new Date(value).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });

export default function ConversationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [actionError, setError] = useState("");
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [retrying, setRetrying] = useState("");

  // Sidebar list: filtered by status on the server, by search text on the client.
  const listKey = ["conversations", "sidebar", statusFilter];
  const listQuery = useQuery({
    queryKey: listKey,
    queryFn: async () => {
      const query = new URLSearchParams({ page: "1", limit: "50" });
      if (statusFilter) query.set("status", statusFilter);
      const c = await apiFetch<{ conversations: Conversation[] }>(
        `/api/conversations?${query.toString()}`,
      );
      return c.conversations || [];
    },
  });

  // Messages for the open conversation. Loading them marks the conversation as read.
  const messagesKey = ["messages", id];
  const messagesQuery = useQuery({
    queryKey: messagesKey,
    queryFn: async () => {
      const m = await apiFetch<{ messages: Message[] }>(`/api/messages/${id}`);
      await apiFetch(`/api/conversations/${id}/read`, { method: "POST" });
      return m.messages || [];
    },
  });

  const conversations = useMemo(() => listQuery.data ?? [], [listQuery.data]);
  const messages = messagesQuery.data ?? [];
  const loading = listQuery.isPending;
  const messagesLoading = messagesQuery.isPending;
  const loadError = listQuery.error ?? messagesQuery.error;
  const error =
    actionError || (loadError ? errorMessage(loadError, "Unable to load this conversation.") : "");
  const setMessages = (update: (items: Message[]) => Message[]) =>
    queryClient.setQueryData<Message[]>(messagesKey, (items) => update(items ?? []));
  const setConversations = (update: (items: Conversation[]) => Conversation[]) =>
    queryClient.setQueryData<Conversation[]>(listKey, (items) => update(items ?? []));

  const conversation = conversations.find((c) => c.id === id);
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return conversations.filter(
      (c) =>
        !q ||
        c.customerName.toLowerCase().includes(q) ||
        (c.phone ?? "").toLowerCase().includes(q) ||
        c.channel?.name.toLowerCase().includes(q),
    );
  }, [conversations, search]);

  async function send() {
    if (!input.trim() || sending || !id) return;
    try {
      setSending(true);
      setError("");
      const d = await apiFetch<{ message: Message }>(`/api/messages/${id}`, {
        method: "POST",
        body: JSON.stringify({ content: input.trim() }),
      });
      setMessages((m) => [...m, d.message]);
      setInput("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to send message.");
    } finally {
      setSending(false);
    }
  }

  async function updateStatus(status: Conversation["status"]) {
    if (!conversation || updatingStatus || status === conversation.status) return;
    try {
      setUpdatingStatus(true);
      setError("");
      await apiFetch(`/api/conversations/${id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      setConversations((items) => items.map((c) => (c.id === id ? { ...c, status } : c)));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to update conversation status.");
    } finally {
      setUpdatingStatus(false);
    }
  }

  async function retry(messageId: string) {
    if (retrying) return;
    try {
      setRetrying(messageId);
      setError("");
      const d = await apiFetch<{ message: Message }>(`/api/messages/${id}/${messageId}/retry`, {
        method: "POST",
      });
      setMessages((items) => items.map((m) => (m.id === messageId ? d.message : m)));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to retry message.");
    } finally {
      setRetrying("");
    }
  }

  return (
    <div>
      <div>
        <div className="flex min-w-0 flex-1 p-3 md:p-6 lg:p-8">
          <div className="flex min-h-[calc(100vh-1.5rem)] w-full overflow-hidden rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)] lg:min-h-[calc(100vh-3rem)]">
            <aside className="hidden w-80 shrink-0 flex-col border-r border-line lg:flex">
              <div className="border-b border-line px-5 py-5">
                <div className="flex items-center justify-between">
                  <div>
                    <h1 className="text-lg font-semibold">Inbox</h1>
                    <p className="mt-1 text-xs text-fg-subtle">WhatsApp conversations</p>
                  </div>
                  <Link href="/conversations" className="text-xs text-info">
                    View all
                  </Link>
                </div>
                <div className="mt-4 flex gap-2">
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search"
                    className="min-w-0 flex-1 rounded-xl border border-line-strong bg-surface px-3 py-2.5 text-sm outline-none"
                  />
                  <select
                    value={statusFilter}
                    onChange={(e) => {
                      setStatusFilter(e.target.value);
                    }}
                    className="w-28 rounded-xl border border-line-strong bg-surface px-2 py-2.5 text-xs outline-none"
                  >
                    <option value="">All</option>
                    <option value="open">Open</option>
                    <option value="human-handoff">Handoff</option>
                    <option value="closed">Closed</option>
                  </select>
                </div>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto p-2">
                {filtered.length === 0 ? (
                  <p className="p-5 text-center text-xs text-fg-subtle">No conversations found.</p>
                ) : (
                  filtered.map((c) => (
                    <Link
                      key={c.id}
                      href={`/conversations/${c.id}`}
                      className={`mb-1 block rounded-lg border p-3 ${c.id === id ? "border-line-strong bg-surface-2" : "border-transparent hover:bg-surface-2/60"}`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium">{c.customerName}</p>
                          <p className="mt-1 truncate text-xs text-fg-subtle">{c.phone}</p>
                        </div>
                        {c.unreadCount > 0 && (
                          <span className="rounded-full bg-brand px-2 py-0.5 text-[10px] font-bold text-brand-fg">
                            {c.unreadCount}
                          </span>
                        )}
                      </div>
                      <div className="mt-2 flex items-center justify-between gap-2">
                        <p className="truncate text-xs text-fg-muted">
                          {c.lastMessage || "No messages yet"}
                        </p>
                        <span
                          className={`shrink-0 rounded-full px-2 py-1 text-[10px] ${statusClass(c.status)}`}
                        >
                          {statusLabel(c.status)}
                        </span>
                      </div>
                    </Link>
                  ))
                )}
              </div>
            </aside>
            <section className="flex min-w-0 flex-1 flex-col bg-bg/40">
              <header className="border-b border-line bg-surface px-4 py-4 md:px-6">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <Link
                      href="/conversations"
                      className="mb-2 inline-block text-xs text-fg-muted lg:hidden"
                    >
                      ← Back to inbox
                    </Link>
                    <h2 className="truncate text-lg font-semibold">
                      {conversation?.customerName || "Conversation"}
                    </h2>
                    <p className="mt-1 truncate text-sm text-fg-muted">
                      {conversation?.phone || "Loading customer details..."}
                    </p>
                  </div>
                  {conversation && (
                    <div className="flex items-center gap-2">
                      <select
                        value={conversation.status}
                        onChange={(e) =>
                          void updateStatus(e.target.value as Conversation["status"])
                        }
                        disabled={updatingStatus}
                        className="rounded-xl border border-line-strong bg-surface px-3 py-2 text-xs outline-none"
                      >
                        <option value="open">Open</option>
                        <option value="human-handoff">Human Handoff</option>
                        <option value="closed">Closed</option>
                      </select>
                      <span
                        className={`hidden rounded-full px-3 py-1.5 text-xs md:inline-block ${statusClass(conversation.status)}`}
                      >
                        {statusLabel(conversation.status)}
                      </span>
                    </div>
                  )}
                </div>
              </header>
              <div className="grid min-h-0 flex-1 lg:grid-cols-[minmax(0,1fr)_280px]">
                {" "}
                <div className="min-h-0 overflow-y-auto px-4 py-5 md:px-8">
                  <div className="mx-auto flex w-full max-w-4xl flex-col gap-4">
                    {loading || messagesLoading ? (
                      <p className="py-12 text-center text-sm text-fg-muted">
                        Loading conversation…
                      </p>
                    ) : error && messages.length === 0 ? (
                      <p className="py-12 text-center text-sm text-danger">{error}</p>
                    ) : messages.length === 0 ? (
                      <p className="py-12 text-center text-sm text-fg-muted">
                        No messages in this conversation yet.
                      </p>
                    ) : (
                      messages.map((m) => (
                        <div
                          key={m.id}
                          className={`flex ${m.direction === "outbound" ? "justify-end" : "justify-start"}`}
                        >
                          <div
                            className={`max-w-[88%] rounded-2xl px-4 py-3 text-sm ${m.direction === "outbound" ? "rounded-br-md bg-gradient-brand text-brand-fg shadow-[var(--shadow-glow)]" : "rounded-bl-md border border-line bg-surface text-fg shadow-[var(--shadow-card)]"}`}
                          >
                            <p className="whitespace-pre-wrap leading-6">{m.content}</p>
                            <div className="mt-2 flex items-center justify-end gap-2 text-[11px] opacity-80">
                              <span>{formatDate(m.createdAt)}</span>
                              {m.direction === "outbound" && m.deliveryStatus && (
                                <span className={deliveryClass(m.deliveryStatus)}>
                                  · {deliveryLabel(m.deliveryStatus)}
                                </span>
                              )}
                            </div>
                            {m.direction === "outbound" && m.deliveryStatus === "failed" && (
                              <div className="mt-2 flex items-center justify-end gap-3">
                                <p className="text-right text-[10px] text-danger">
                                  {m.deliveryError || "Delivery failed"}
                                </p>
                                <button
                                  onClick={() => void retry(m.id)}
                                  disabled={retrying === m.id}
                                  className="rounded-md border border-red-400/40 px-2 py-1 text-[10px] text-danger hover:bg-danger/10 disabled:opacity-50"
                                >
                                  {retrying === m.id ? "Retrying…" : "Retry"}
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                  {error && messages.length > 0 && (
                    <p className="mx-auto mt-4 max-w-4xl rounded-lg border border-danger/20 bg-danger/5 p-3 text-xs text-danger">
                      {error}
                    </p>
                  )}
                </div>
                <aside className="hidden border-l border-line bg-surface/70 p-5 lg:block">
                  <p className="text-xs font-semibold uppercase tracking-wider text-fg-subtle">
                    Customer context
                  </p>
                  {conversation ? (
                    <div className="mt-4 space-y-5">
                      <div>
                        <p className="text-sm font-medium">{conversation.customerName}</p>
                        <p className="mt-1 text-xs text-fg-muted">{conversation.phone}</p>
                        {conversation.email && (
                          <p className="mt-1 truncate text-xs text-fg-muted">
                            {conversation.email}
                          </p>
                        )}
                      </div>
                      {conversation.channel && (
                        <div>
                          <p className="text-[11px] uppercase text-fg-subtle">Channel</p>
                          <p className="mt-1 text-sm text-fg-soft">{conversation.channel.name}</p>
                          <p className="mt-1 text-[10px] text-fg-subtle">
                            {conversation.channel.phoneNumberId}
                          </p>
                        </div>
                      )}
                      <div>
                        <p className="text-[11px] uppercase text-fg-subtle">Status</p>
                        <span
                          className={`mt-2 inline-block rounded-full px-2.5 py-1 text-[10px] ${statusClass(conversation.status)}`}
                        >
                          {statusLabel(conversation.status)}
                        </span>
                      </div>
                      {conversation.tags.length > 0 && (
                        <div>
                          <p className="text-[11px] uppercase text-fg-subtle">Tags</p>
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {conversation.tags.map((tag) => (
                              <span
                                key={tag}
                                className="rounded-full bg-surface-2 px-2 py-1 text-[10px] text-fg-soft"
                              >
                                {tag}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                      {conversation.notes && (
                        <div>
                          <p className="text-[11px] uppercase text-fg-subtle">Notes</p>
                          <p className="mt-2 whitespace-pre-wrap text-xs leading-5 text-fg-muted">
                            {conversation.notes}
                          </p>
                        </div>
                      )}
                      <Link
                        href={`/customers/${conversation.customerId}`}
                        className="block rounded-lg border border-line-strong px-3 py-2 text-center text-xs text-info hover:bg-surface-2"
                      >
                        View customer
                      </Link>
                    </div>
                  ) : (
                    <p className="mt-4 text-xs text-fg-subtle">Customer details unavailable.</p>
                  )}
                </aside>
              </div>
              <footer className="border-t border-line bg-surface px-4 py-4 md:px-5">
                <div className="mx-auto flex w-full max-w-4xl gap-3">
                  <input
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        void send();
                      }
                    }}
                    placeholder={
                      conversation?.status === "closed"
                        ? "Conversation is closed"
                        : "Type a message…"
                    }
                    disabled={!conversation || conversation.status === "closed" || sending}
                    className="flex-1 rounded-xl border border-line-strong bg-bg px-4 py-3 text-sm outline-none disabled:opacity-50"
                  />
                  <button
                    onClick={() => void send()}
                    disabled={
                      !conversation || conversation.status === "closed" || sending || !input.trim()
                    }
                    className="rounded-xl bg-brand px-5 py-3 text-sm font-medium text-brand-fg disabled:opacity-50"
                  >
                    {sending ? "Sending…" : "Send"}
                  </button>
                </div>
              </footer>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
