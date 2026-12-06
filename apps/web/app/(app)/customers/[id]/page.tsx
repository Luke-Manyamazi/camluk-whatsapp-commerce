"use client";

import Link from "next/link";
import { use, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";

type Customer = {
  id: string;
  name: string;
  phone: string;
  email: string;
  tags: string[];
  notes: string;
  created_at: string;
  updated_at: string;
  conversations: { id: string; status: "open" | "closed" | "human-handoff"; updated_at: string }[];
  leads: { id: string; status: string; service_category: string | null; created_at: string }[];
};
const formatDate = (date: string) => new Date(date).toLocaleString();
const formatStatus = (status: string) =>
  status.replace(/-/g, " ").replace(/\b\w/g, (l) => l.toUpperCase());

export default function CustomerDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const queryClient = useQueryClient();
  const queryKey = ["customers", "detail", id];
  const query = useQuery({
    queryKey,
    queryFn: async () => (await apiFetch<{ customer: Customer }>(`/api/customers/${id}`)).customer,
  });
  const customer = query.data ?? null;
  const loading = query.isPending;
  const error = query.isError ? "Unable to load customer. Please try again." : "";
  const loadCustomer = () => void query.refetch();
  const setCustomer = (next: Customer) => queryClient.setQueryData(queryKey, next);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [form, setForm] = useState({ name: "", phone: "", email: "", tags: "", notes: "" });
  function startEditing(current: Customer) {
    setForm({
      name: current.name,
      phone: current.phone ?? "",
      email: current.email ?? "",
      tags: current.tags.join(", "),
      notes: current.notes,
    });
    setSaveError("");
    setEditing(true);
  }
  async function saveCustomer(event: React.FormEvent) {
    event.preventDefault();
    if (!customer) return;
    setSaving(true);
    setSaveError("");
    setSaveSuccess(false);
    try {
      const data = await apiFetch<{ customer: Customer }>(`/api/customers/${customer.id}`, {
        method: "PUT",
        body: JSON.stringify({
          name: form.name,
          phone: form.phone,
          email: form.email,
          tags: form.tags.split(","),
          notes: form.notes,
        }),
      });
      setCustomer({ ...customer, ...data.customer });
      setForm({
        name: data.customer.name,
        phone: data.customer.phone,
        email: data.customer.email,
        tags: data.customer.tags.join(", "),
        notes: data.customer.notes,
      });
      setEditing(false);
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : "Unable to save customer.");
    } finally {
      setSaving(false);
    }
  }
  return (
    <div>
      <div>
        <section className="flex-1">
          <header className="px-4 pt-6 md:px-8 md:pt-8">
            <Link href="/customers" className="text-sm text-fg-muted hover:text-fg">
              ← Back to Customers
            </Link>
            <h1 className="mt-2 text-2xl font-bold">Customer Details</h1>
          </header>
          <div className="p-4 md:p-8">
            {loading ? (
              <div className="rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)] p-8 text-center text-sm text-fg-muted">
                Loading customer...
              </div>
            ) : error ? (
              <div className="rounded-xl border border-danger/20 bg-danger/10 p-8 text-center text-sm text-danger">
                {error}
                <button onClick={loadCustomer} className="ml-3 underline">
                  Retry
                </button>
              </div>
            ) : !customer ? (
              <div className="rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)] p-8 text-center text-sm text-fg-muted">
                Customer not found.
              </div>
            ) : (
              <>
                <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <h2 className="text-3xl font-bold">{customer.name}</h2>
                    <p className="mt-2 text-sm text-fg-muted">Customer profile and activity</p>
                  </div>
                  {!editing && (
                    <button
                      onClick={() => startEditing(customer)}
                      className="rounded-lg border border-line-strong bg-surface px-4 py-2 text-sm font-medium hover:bg-surface-2"
                    >
                      Edit customer
                    </button>
                  )}
                </div>
                {saveSuccess && (
                  <div className="mb-6 rounded-lg border border-success/20 bg-success/10 p-3 text-sm text-success">
                    Customer updated successfully.
                  </div>
                )}
                {editing && (
                  <form
                    onSubmit={saveCustomer}
                    className="mb-8 rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)] p-6"
                  >
                    <div className="mb-5 flex items-center justify-between">
                      <h3 className="font-semibold">Edit customer</h3>
                      <button
                        type="button"
                        onClick={() => setEditing(false)}
                        className="text-sm text-fg-muted hover:text-fg"
                      >
                        Cancel
                      </button>
                    </div>
                    {saveError && (
                      <div className="mb-5 rounded-lg border border-danger/20 bg-danger/10 p-3 text-sm text-danger">
                        {saveError}
                      </div>
                    )}
                    <div className="grid gap-5 md:grid-cols-2">
                      <label className="text-sm text-fg-soft">
                        Name
                        <input
                          required
                          value={form.name}
                          onChange={(e) => setForm({ ...form, name: e.target.value })}
                          className="mt-2 w-full rounded-xl border border-line-strong bg-surface px-4 py-2.5 text-fg outline-none transition focus:border-brand focus:ring-4 focus:ring-brand/15"
                        />
                      </label>
                      <label className="text-sm text-fg-soft">
                        Phone
                        <input
                          required
                          value={form.phone}
                          onChange={(e) => setForm({ ...form, phone: e.target.value })}
                          className="mt-2 w-full rounded-xl border border-line-strong bg-surface px-4 py-2.5 text-fg outline-none transition focus:border-brand focus:ring-4 focus:ring-brand/15"
                        />
                      </label>
                      <label className="text-sm text-fg-soft">
                        Email
                        <input
                          type="email"
                          value={form.email}
                          onChange={(e) => setForm({ ...form, email: e.target.value })}
                          className="mt-2 w-full rounded-xl border border-line-strong bg-surface px-4 py-2.5 text-fg outline-none transition focus:border-brand focus:ring-4 focus:ring-brand/15"
                        />
                      </label>
                      <label className="text-sm text-fg-soft">
                        Tags
                        <span className="mt-2 block text-xs text-fg-subtle">
                          Separate tags with commas
                        </span>
                        <input
                          value={form.tags}
                          onChange={(e) => setForm({ ...form, tags: e.target.value })}
                          placeholder="vip, website, follow-up"
                          className="mt-2 w-full rounded-xl border border-line-strong bg-surface px-4 py-2.5 text-fg outline-none transition focus:border-brand focus:ring-4 focus:ring-brand/15"
                        />
                      </label>
                      <label className="text-sm text-fg-soft md:col-span-2">
                        Notes
                        <textarea
                          rows={4}
                          value={form.notes}
                          onChange={(e) => setForm({ ...form, notes: e.target.value })}
                          placeholder="Add useful customer notes..."
                          className="mt-2 w-full resize-y rounded-xl border border-line-strong bg-surface px-4 py-2.5 text-fg outline-none transition focus:border-brand focus:ring-4 focus:ring-brand/15"
                        />
                      </label>
                    </div>
                    <div className="mt-5 flex justify-end">
                      <button
                        disabled={saving}
                        className="rounded-lg bg-brand px-5 py-2.5 text-sm font-semibold text-brand-fg disabled:opacity-50"
                      >
                        {saving ? "Saving..." : "Save changes"}
                      </button>
                    </div>
                  </form>
                )}
                <div className="grid gap-6 lg:grid-cols-3">
                  <div className="rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)] p-6">
                    <h3 className="font-semibold text-fg-soft">Contact Information</h3>
                    <div className="mt-5 space-y-4">
                      <div>
                        <p className="text-xs text-fg-subtle">Phone</p>
                        <p className="mt-1 text-sm">{customer.phone}</p>
                      </div>
                      <div>
                        <p className="text-xs text-fg-subtle">Email</p>
                        <p className="mt-1 text-sm">{customer.email || "No email"}</p>
                      </div>
                      <div>
                        <p className="text-xs text-fg-subtle">Customer Since</p>
                        <p className="mt-1 text-sm">{formatDate(customer.created_at)}</p>
                      </div>
                      <div>
                        <p className="text-xs text-fg-subtle">Last Updated</p>
                        <p className="mt-1 text-sm">{formatDate(customer.updated_at)}</p>
                      </div>
                    </div>
                    <div className="mt-6 border-t border-line pt-5">
                      <p className="text-xs text-fg-subtle">Tags</p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        {customer.tags.length ? (
                          customer.tags.map((tag) => (
                            <span
                              key={tag}
                              className="rounded-full border border-line-strong bg-bg px-3 py-1 text-xs text-fg-soft"
                            >
                              {tag}
                            </span>
                          ))
                        ) : (
                          <span className="text-sm text-fg-subtle">No tags</span>
                        )}
                      </div>
                    </div>
                    <div className="mt-6 border-t border-line pt-5">
                      <p className="text-xs text-fg-subtle">Notes</p>
                      <p className="mt-2 whitespace-pre-wrap text-sm text-fg-soft">
                        {customer.notes || "No notes added."}
                      </p>
                    </div>
                  </div>
                  <div className="rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)] p-6">
                    <h3 className="font-semibold text-fg-soft">Conversations</h3>
                    <p className="mt-4 text-4xl font-bold">{customer.conversations.length}</p>
                    <p className="mt-2 text-sm text-fg-subtle">Total conversations</p>
                    <div className="mt-6 space-y-3">
                      {customer.conversations.length === 0 ? (
                        <p className="text-sm text-fg-subtle">No conversations yet.</p>
                      ) : (
                        customer.conversations.map((c) => (
                          <Link
                            key={c.id}
                            href={`/conversations/${c.id}`}
                            className="block rounded-lg border border-line p-4 hover:bg-surface-2"
                          >
                            <div className="flex justify-between gap-3">
                              <span className="text-sm font-medium">Conversation</span>
                              <span className="rounded-full bg-info/10 px-2 py-1 text-xs text-info">
                                {formatStatus(c.status)}
                              </span>
                            </div>
                            <p className="mt-2 text-xs text-fg-subtle">
                              Updated {formatDate(c.updated_at)}
                            </p>
                          </Link>
                        ))
                      )}
                    </div>
                  </div>
                  <div className="rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)] p-6">
                    <h3 className="font-semibold text-fg-soft">Leads</h3>
                    <p className="mt-4 text-4xl font-bold">{customer.leads.length}</p>
                    <p className="mt-2 text-sm text-fg-subtle">Total leads</p>
                    <div className="mt-6 space-y-3">
                      {customer.leads.length === 0 ? (
                        <p className="text-sm text-fg-subtle">No leads yet.</p>
                      ) : (
                        customer.leads.map((l) => (
                          <Link
                            key={l.id}
                            href={`/leads/${l.id}`}
                            className="block rounded-lg border border-line p-4 hover:bg-surface-2"
                          >
                            <div className="flex justify-between gap-3">
                              <span className="text-sm font-medium">
                                {l.service_category
                                  ? formatStatus(l.service_category)
                                  : "General enquiry"}
                              </span>
                              <span className="rounded-full bg-violet/10 px-2 py-1 text-xs text-violet">
                                {formatStatus(l.status)}
                              </span>
                            </div>
                            <p className="mt-2 text-xs text-fg-subtle">
                              Created {formatDate(l.created_at)}
                            </p>
                          </Link>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
