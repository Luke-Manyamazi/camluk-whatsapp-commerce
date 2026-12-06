"use client";

import { SERVICE_CATEGORY_OPTIONS } from "@/lib/service-categories";
import Link from "next/link";
import { useEffect, useState } from "react";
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
const statuses = ["new", "contacted", "qualified", "converted", "lost"];
const formatStatus = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const formatService = (s: string | null) =>
  s
    ? s
        .split("-")
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(" ")
    : "Not specified";
const statusClass = (s: string) =>
  ({
    new: "bg-info/10 text-info",
    contacted: "bg-warning/10 text-warning",
    qualified: "bg-violet/10 text-violet",
    converted: "bg-success/10 text-success",
    lost: "bg-danger/10 text-danger",
  })[s] || "bg-surface-2 text-fg-muted";
export default function LeadDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const [lead, setLead] = useState<Lead | null>(null),
    [loading, setLoading] = useState(true),
    [saving, setSaving] = useState(false),
    [error, setError] = useState(""),
    [success, setSuccess] = useState(""),
    [status, setStatus] = useState(""),
    [serviceCategory, setServiceCategory] = useState(""),
    [notes, setNotes] = useState("");
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const { id } = await params;
        const d = await apiFetch<{ lead: Lead }>(`/api/leads/${id}`);
        if (active) {
          setLead(d.lead);
          setStatus(d.lead.status || "");
          setServiceCategory(d.lead.serviceCategory || "");
          setNotes(d.lead.notes || "");
        }
      } catch (e) {
        console.error(e);
        if (active) setError("Unable to load this lead. Please try again.");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [params]);
  async function save() {
    if (!lead) return;
    try {
      setSaving(true);
      setError("");
      setSuccess("");
      const d = await apiFetch<{ lead: Partial<Lead> }>(`/api/leads/${lead.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status, serviceCategory, notes }),
      });
      if (d.lead) setLead({ ...lead, ...d.lead });
      setSuccess("Lead updated successfully.");
    } catch (e) {
      console.error(e);
      setError("Unable to update this lead. Please try again.");
    } finally {
      setSaving(false);
    }
  }
  return (
    <div>
      <div>
        <section className="flex-1">
          <header className="px-4 pt-6 md:px-8 md:pt-8">
            <Link href="/leads" className="text-sm text-fg-muted hover:text-fg">
              ← Back to Leads
            </Link>
            <div className="mt-3 flex items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold text-fg md:text-[28px]">
                  {lead?.customerName || "Lead Details"}
                </h1>
                <p className="mt-1 text-sm text-fg-muted">Lead details and follow-up management</p>
              </div>
              {lead && (
                <span className={`rounded-full px-3 py-1 text-xs ${statusClass(status)}`}>
                  {formatStatus(status)}
                </span>
              )}
            </div>
          </header>
          <div className="p-4 md:p-8">
            {loading ? (
              <div className="rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)] p-8 text-center text-sm text-fg-muted">
                Loading lead...
              </div>
            ) : error && !lead ? (
              <div className="rounded-xl border border-danger/30 bg-danger/10 p-8 text-center text-sm text-danger">
                {error}
              </div>
            ) : !lead ? null : (
              <>
                <div className="mb-6 space-y-3">
                  {success && (
                    <div className="rounded-lg border border-green-900 bg-green-950/30 px-4 py-3 text-sm text-success">
                      {success}
                    </div>
                  )}
                  {error && (
                    <div className="rounded-lg border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger">
                      {error}
                    </div>
                  )}
                </div>
                <div className="grid gap-6 lg:grid-cols-3">
                  <div className="space-y-6 lg:col-span-2">
                    <div className="rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)] p-6">
                      <h2 className="text-lg font-semibold">Lead information</h2>
                      <div className="mt-6 grid gap-6 sm:grid-cols-2">
                        <div>
                          <p className="text-xs text-fg-subtle">Customer</p>
                          <p className="mt-2 text-sm">{lead.customerName}</p>
                        </div>
                        <div>
                          <p className="text-xs text-fg-subtle">Phone</p>
                          <p className="mt-2 text-sm">{lead.phone || "Not provided"}</p>
                        </div>
                        <div>
                          <p className="text-xs text-fg-subtle">Email</p>
                          <p className="mt-2 text-sm">{lead.email || "Not provided"}</p>
                        </div>
                        <div>
                          <p className="text-xs text-fg-subtle">Service</p>
                          <p className="mt-2 text-sm">{formatService(lead.serviceCategory)}</p>
                        </div>
                      </div>
                    </div>
                    <div className="rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)] p-6">
                      <h2 className="text-lg font-semibold">Lead notes</h2>
                      <textarea
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        rows={6}
                        className="mt-4 w-full rounded-xl border border-line-strong bg-surface px-4 py-3 text-sm text-fg outline-none transition focus:border-brand focus:ring-4 focus:ring-brand/15"
                        placeholder="Add notes about this lead..."
                      />
                    </div>
                  </div>
                  <div className="space-y-6">
                    <div className="rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)] p-6">
                      <h2 className="text-lg font-semibold">Update lead</h2>
                      <div className="mt-6 space-y-5">
                        <div>
                          <label className="text-xs uppercase tracking-wide text-fg-subtle">
                            Status
                          </label>
                          <select
                            value={status}
                            onChange={(e) => setStatus(e.target.value)}
                            className="mt-2 w-full rounded-xl border border-line-strong bg-surface px-4 py-3 text-sm"
                          >
                            <option value="">Not specified</option>
                            {statuses.map((s) => (
                              <option key={s} value={s}>
                                {formatStatus(s)}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="text-xs uppercase tracking-wide text-fg-subtle">
                            Service category
                          </label>
                          <select
                            value={serviceCategory}
                            onChange={(e) => setServiceCategory(e.target.value)}
                            className="mt-2 w-full rounded-xl border border-line-strong bg-surface px-4 py-3 text-sm"
                          >
                            <option value="">Not specified</option>
                            {SERVICE_CATEGORY_OPTIONS.map((option) => (
                              <option key={option.value} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                        </div>
                        <button
                          onClick={save}
                          disabled={saving}
                          className="w-full rounded-lg bg-brand px-4 py-3 text-sm font-medium text-brand-fg disabled:opacity-50"
                        >
                          {saving ? "Saving..." : "Save changes"}
                        </button>
                      </div>
                    </div>
                    <div className="rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)] p-6">
                      <h2 className="text-lg font-semibold">Lead metadata</h2>
                      <div className="mt-5 space-y-4 text-sm">
                        <div>
                          <p className="text-xs text-fg-subtle">Created</p>
                          <p className="mt-1 text-fg-soft">
                            {new Date(lead.createdAt).toLocaleString()}
                          </p>
                        </div>
                        <div>
                          <p className="text-xs text-fg-subtle">Last updated</p>
                          <p className="mt-1 text-fg-soft">
                            {new Date(lead.updatedAt).toLocaleString()}
                          </p>
                        </div>
                        <div>
                          <p className="text-xs text-fg-subtle">Lead ID</p>
                          <p className="mt-1 break-all text-xs text-fg-muted">{lead.id}</p>
                        </div>
                      </div>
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
