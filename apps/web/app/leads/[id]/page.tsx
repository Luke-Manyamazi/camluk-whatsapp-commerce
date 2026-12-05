"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import Sidebar from "../../../components/Sidebar";
import { apiFetch } from "../../../lib/api";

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
    new: "bg-blue-500/10 text-blue-400",
    contacted: "bg-yellow-500/10 text-yellow-400",
    qualified: "bg-purple-500/10 text-purple-400",
    converted: "bg-green-500/10 text-green-400",
    lost: "bg-red-500/10 text-red-400",
  })[s] || "bg-slate-800 text-slate-400";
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
    <main className="min-h-screen bg-slate-950 text-white">
      <div className="flex min-h-screen">
        <Sidebar />
        <section className="flex-1">
          <header className="border-b border-slate-800 px-6 py-5 md:px-10">
            <Link href="/leads" className="text-sm text-slate-400 hover:text-white">
              ← Back to Leads
            </Link>
            <div className="mt-3 flex items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold">{lead?.customerName || "Lead Details"}</h1>
                <p className="mt-1 text-sm text-slate-400">Lead details and follow-up management</p>
              </div>
              {lead && (
                <span className={`rounded-full px-3 py-1 text-xs ${statusClass(status)}`}>
                  {formatStatus(status)}
                </span>
              )}
            </div>
          </header>
          <div className="p-6 md:p-10">
            {loading ? (
              <div className="rounded-xl border border-slate-800 bg-slate-900 p-8 text-center text-sm text-slate-400">
                Loading lead...
              </div>
            ) : error && !lead ? (
              <div className="rounded-xl border border-red-900 bg-red-950/30 p-8 text-center text-sm text-red-400">
                {error}
              </div>
            ) : !lead ? null : (
              <>
                <div className="mb-6 space-y-3">
                  {success && (
                    <div className="rounded-lg border border-green-900 bg-green-950/30 px-4 py-3 text-sm text-green-400">
                      {success}
                    </div>
                  )}
                  {error && (
                    <div className="rounded-lg border border-red-900 bg-red-950/30 px-4 py-3 text-sm text-red-400">
                      {error}
                    </div>
                  )}
                </div>
                <div className="grid gap-6 lg:grid-cols-3">
                  <div className="space-y-6 lg:col-span-2">
                    <div className="rounded-xl border border-slate-800 bg-slate-900 p-6">
                      <h2 className="text-lg font-semibold">Lead information</h2>
                      <div className="mt-6 grid gap-6 sm:grid-cols-2">
                        <div>
                          <p className="text-xs text-slate-500">Customer</p>
                          <p className="mt-2 text-sm">{lead.customerName}</p>
                        </div>
                        <div>
                          <p className="text-xs text-slate-500">Phone</p>
                          <p className="mt-2 text-sm">{lead.phone || "Not provided"}</p>
                        </div>
                        <div>
                          <p className="text-xs text-slate-500">Email</p>
                          <p className="mt-2 text-sm">{lead.email || "Not provided"}</p>
                        </div>
                        <div>
                          <p className="text-xs text-slate-500">Service</p>
                          <p className="mt-2 text-sm">{formatService(lead.serviceCategory)}</p>
                        </div>
                      </div>
                    </div>
                    <div className="rounded-xl border border-slate-800 bg-slate-900 p-6">
                      <h2 className="text-lg font-semibold">Lead notes</h2>
                      <textarea
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        rows={6}
                        className="mt-4 w-full rounded-lg border border-slate-700 bg-slate-950 px-4 py-3 text-sm text-white outline-none focus:border-slate-500"
                        placeholder="Add notes about this lead..."
                      />
                    </div>
                  </div>
                  <div className="space-y-6">
                    <div className="rounded-xl border border-slate-800 bg-slate-900 p-6">
                      <h2 className="text-lg font-semibold">Update lead</h2>
                      <div className="mt-6 space-y-5">
                        <div>
                          <label className="text-xs uppercase tracking-wide text-slate-500">
                            Status
                          </label>
                          <select
                            value={status}
                            onChange={(e) => setStatus(e.target.value)}
                            className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-4 py-3 text-sm"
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
                          <label className="text-xs uppercase tracking-wide text-slate-500">
                            Service category
                          </label>
                          <select
                            value={serviceCategory}
                            onChange={(e) => setServiceCategory(e.target.value)}
                            className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-4 py-3 text-sm"
                          >
                            <option value="">Not specified</option>
                            <option value="web-development">Web Development</option>
                            <option value="business-software">Business Software</option>
                            <option value="ai-automation">AI & Automation</option>
                            <option value="cloud-deployment">Cloud & Deployment</option>
                          </select>
                        </div>
                        <button
                          onClick={save}
                          disabled={saving}
                          className="w-full rounded-lg bg-white px-4 py-3 text-sm font-medium text-slate-950 disabled:opacity-50"
                        >
                          {saving ? "Saving..." : "Save changes"}
                        </button>
                      </div>
                    </div>
                    <div className="rounded-xl border border-slate-800 bg-slate-900 p-6">
                      <h2 className="text-lg font-semibold">Lead metadata</h2>
                      <div className="mt-5 space-y-4 text-sm">
                        <div>
                          <p className="text-xs text-slate-500">Created</p>
                          <p className="mt-1 text-slate-300">
                            {new Date(lead.createdAt).toLocaleString()}
                          </p>
                        </div>
                        <div>
                          <p className="text-xs text-slate-500">Last updated</p>
                          <p className="mt-1 text-slate-300">
                            {new Date(lead.updatedAt).toLocaleString()}
                          </p>
                        </div>
                        <div>
                          <p className="text-xs text-slate-500">Lead ID</p>
                          <p className="mt-1 break-all text-xs text-slate-400">{lead.id}</p>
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
    </main>
  );
}
