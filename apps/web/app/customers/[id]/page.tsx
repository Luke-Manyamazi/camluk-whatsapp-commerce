"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import Sidebar from "../../../components/Sidebar";
import { apiFetch } from "../../../lib/api";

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
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [form, setForm] = useState({ name: "", phone: "", email: "", tags: "", notes: "" });
  async function loadCustomer() {
    setLoading(true);
    setError("");
    try {
      const { id } = await params;
      const data = await apiFetch<{ customer: Customer }>(`/api/customers/${id}`);
      setCustomer(data.customer);
      setForm({
        name: data.customer.name,
        phone: data.customer.phone,
        email: data.customer.email,
        tags: data.customer.tags.join(", "),
        notes: data.customer.notes,
      });
    } catch (e) {
      console.error(e);
      setError("Unable to load customer. Please try again.");
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    loadCustomer();
  }, [params]);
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
    <main className="min-h-screen bg-slate-950 text-white">
      <div className="flex min-h-screen">
        <Sidebar />
        <section className="flex-1">
          <header className="border-b border-slate-800 px-6 py-5 md:px-10">
            <Link href="/customers" className="text-sm text-slate-400 hover:text-white">
              ← Back to Customers
            </Link>
            <h1 className="mt-2 text-2xl font-bold">Customer Details</h1>
          </header>
          <div className="p-6 md:p-10">
            {loading ? (
              <div className="rounded-xl border border-slate-800 bg-slate-900 p-8 text-center text-sm text-slate-400">
                Loading customer...
              </div>
            ) : error ? (
              <div className="rounded-xl border border-red-500/20 bg-red-500/10 p-8 text-center text-sm text-red-400">
                {error}
                <button onClick={loadCustomer} className="ml-3 underline">
                  Retry
                </button>
              </div>
            ) : !customer ? (
              <div className="rounded-xl border border-slate-800 bg-slate-900 p-8 text-center text-sm text-slate-400">
                Customer not found.
              </div>
            ) : (
              <>
                <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <h2 className="text-3xl font-bold">{customer.name}</h2>
                    <p className="mt-2 text-sm text-slate-400">Customer profile and activity</p>
                  </div>
                  {!editing && (
                    <button
                      onClick={() => {
                        setSaveError("");
                        setEditing(true);
                      }}
                      className="rounded-lg border border-slate-700 bg-slate-900 px-4 py-2 text-sm font-medium hover:bg-slate-800"
                    >
                      Edit customer
                    </button>
                  )}
                </div>
                {saveSuccess && (
                  <div className="mb-6 rounded-lg border border-green-500/20 bg-green-500/10 p-3 text-sm text-green-400">
                    Customer updated successfully.
                  </div>
                )}
                {editing && (
                  <form
                    onSubmit={saveCustomer}
                    className="mb-8 rounded-xl border border-slate-800 bg-slate-900 p-6"
                  >
                    <div className="mb-5 flex items-center justify-between">
                      <h3 className="font-semibold">Edit customer</h3>
                      <button
                        type="button"
                        onClick={() => setEditing(false)}
                        className="text-sm text-slate-400 hover:text-white"
                      >
                        Cancel
                      </button>
                    </div>
                    {saveError && (
                      <div className="mb-5 rounded-lg border border-red-500/20 bg-red-500/10 p-3 text-sm text-red-400">
                        {saveError}
                      </div>
                    )}
                    <div className="grid gap-5 md:grid-cols-2">
                      <label className="text-sm text-slate-300">
                        Name
                        <input
                          required
                          value={form.name}
                          onChange={(e) => setForm({ ...form, name: e.target.value })}
                          className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-4 py-2.5 text-white outline-none focus:border-slate-500"
                        />
                      </label>
                      <label className="text-sm text-slate-300">
                        Phone
                        <input
                          required
                          value={form.phone}
                          onChange={(e) => setForm({ ...form, phone: e.target.value })}
                          className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-4 py-2.5 text-white outline-none focus:border-slate-500"
                        />
                      </label>
                      <label className="text-sm text-slate-300">
                        Email
                        <input
                          type="email"
                          value={form.email}
                          onChange={(e) => setForm({ ...form, email: e.target.value })}
                          className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-4 py-2.5 text-white outline-none focus:border-slate-500"
                        />
                      </label>
                      <label className="text-sm text-slate-300">
                        Tags
                        <span className="mt-2 block text-xs text-slate-500">
                          Separate tags with commas
                        </span>
                        <input
                          value={form.tags}
                          onChange={(e) => setForm({ ...form, tags: e.target.value })}
                          placeholder="vip, website, follow-up"
                          className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-4 py-2.5 text-white outline-none focus:border-slate-500"
                        />
                      </label>
                      <label className="text-sm text-slate-300 md:col-span-2">
                        Notes
                        <textarea
                          rows={4}
                          value={form.notes}
                          onChange={(e) => setForm({ ...form, notes: e.target.value })}
                          placeholder="Add useful customer notes..."
                          className="mt-2 w-full resize-y rounded-lg border border-slate-700 bg-slate-950 px-4 py-2.5 text-white outline-none focus:border-slate-500"
                        />
                      </label>
                    </div>
                    <div className="mt-5 flex justify-end">
                      <button
                        disabled={saving}
                        className="rounded-lg bg-white px-5 py-2.5 text-sm font-semibold text-slate-950 disabled:opacity-50"
                      >
                        {saving ? "Saving..." : "Save changes"}
                      </button>
                    </div>
                  </form>
                )}
                <div className="grid gap-6 lg:grid-cols-3">
                  <div className="rounded-xl border border-slate-800 bg-slate-900 p-6">
                    <h3 className="font-semibold text-slate-300">Contact Information</h3>
                    <div className="mt-5 space-y-4">
                      <div>
                        <p className="text-xs text-slate-500">Phone</p>
                        <p className="mt-1 text-sm">{customer.phone}</p>
                      </div>
                      <div>
                        <p className="text-xs text-slate-500">Email</p>
                        <p className="mt-1 text-sm">{customer.email || "No email"}</p>
                      </div>
                      <div>
                        <p className="text-xs text-slate-500">Customer Since</p>
                        <p className="mt-1 text-sm">{formatDate(customer.created_at)}</p>
                      </div>
                      <div>
                        <p className="text-xs text-slate-500">Last Updated</p>
                        <p className="mt-1 text-sm">{formatDate(customer.updated_at)}</p>
                      </div>
                    </div>
                    <div className="mt-6 border-t border-slate-800 pt-5">
                      <p className="text-xs text-slate-500">Tags</p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        {customer.tags.length ? (
                          customer.tags.map((tag) => (
                            <span
                              key={tag}
                              className="rounded-full border border-slate-700 bg-slate-950 px-3 py-1 text-xs text-slate-300"
                            >
                              {tag}
                            </span>
                          ))
                        ) : (
                          <span className="text-sm text-slate-500">No tags</span>
                        )}
                      </div>
                    </div>
                    <div className="mt-6 border-t border-slate-800 pt-5">
                      <p className="text-xs text-slate-500">Notes</p>
                      <p className="mt-2 whitespace-pre-wrap text-sm text-slate-300">
                        {customer.notes || "No notes added."}
                      </p>
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-slate-900 p-6">
                    <h3 className="font-semibold text-slate-300">Conversations</h3>
                    <p className="mt-4 text-4xl font-bold">{customer.conversations.length}</p>
                    <p className="mt-2 text-sm text-slate-500">Total conversations</p>
                    <div className="mt-6 space-y-3">
                      {customer.conversations.length === 0 ? (
                        <p className="text-sm text-slate-500">No conversations yet.</p>
                      ) : (
                        customer.conversations.map((c) => (
                          <Link
                            key={c.id}
                            href={`/conversations/${c.id}`}
                            className="block rounded-lg border border-slate-800 p-4 hover:bg-slate-800"
                          >
                            <div className="flex justify-between gap-3">
                              <span className="text-sm font-medium">Conversation</span>
                              <span className="rounded-full bg-blue-500/10 px-2 py-1 text-xs text-blue-400">
                                {formatStatus(c.status)}
                              </span>
                            </div>
                            <p className="mt-2 text-xs text-slate-500">
                              Updated {formatDate(c.updated_at)}
                            </p>
                          </Link>
                        ))
                      )}
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-slate-900 p-6">
                    <h3 className="font-semibold text-slate-300">Leads</h3>
                    <p className="mt-4 text-4xl font-bold">{customer.leads.length}</p>
                    <p className="mt-2 text-sm text-slate-500">Total leads</p>
                    <div className="mt-6 space-y-3">
                      {customer.leads.length === 0 ? (
                        <p className="text-sm text-slate-500">No leads yet.</p>
                      ) : (
                        customer.leads.map((l) => (
                          <Link
                            key={l.id}
                            href={`/leads/${l.id}`}
                            className="block rounded-lg border border-slate-800 p-4 hover:bg-slate-800"
                          >
                            <div className="flex justify-between gap-3">
                              <span className="text-sm font-medium">
                                {l.service_category
                                  ? formatStatus(l.service_category)
                                  : "General enquiry"}
                              </span>
                              <span className="rounded-full bg-purple-500/10 px-2 py-1 text-xs text-purple-400">
                                {formatStatus(l.status)}
                              </span>
                            </div>
                            <p className="mt-2 text-xs text-slate-500">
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
    </main>
  );
}
