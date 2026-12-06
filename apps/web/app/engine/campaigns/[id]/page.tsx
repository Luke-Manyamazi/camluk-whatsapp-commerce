"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Sidebar from "@/components/Sidebar";
import StatusBadge from "@/components/engine/StatusBadge";
import { apiFetch } from "@/lib/api";
import {
  rate,
  type CampaignMessage,
  type CampaignSummary,
  type OutreachEvent,
} from "@/lib/campaigns";
import { formatDateTime, useActiveRole } from "@/lib/engine";
import { errorMessage } from "@/lib/query";

interface Detail {
  campaign: CampaignSummary;
  messages: CampaignMessage[];
  events: OutreachEvent[];
}

function Stat({ label, value, hint }: { label: string; value: number; hint?: string }) {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
      <p className="text-xs uppercase text-slate-400">{label}</p>
      <p className="mt-1 text-2xl font-semibold">{value}</p>
      {hint && <p className="text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

export default function CampaignDetailPage() {
  const { id } = useParams<{ id: string }>();
  const role = useActiveRole();
  const queryClient = useQueryClient();
  const detail = useQuery({
    queryKey: ["engine", "campaign", id],
    queryFn: () => apiFetch<Detail>(`/api/engine/campaigns/${id}`),
    refetchInterval: (query) => (query.state.data?.campaign.status === "active" ? 15_000 : false),
  });
  const toggle = useMutation({
    mutationFn: (action: "pause" | "resume") =>
      apiFetch(`/api/engine/campaigns/${id}/${action}`, { method: "POST", body: "{}" }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["engine", "campaign", id] }),
  });
  const canManage = role === "owner" || role === "admin";

  return (
    <main className="min-h-screen bg-slate-950 text-white">
      <div className="flex min-h-screen">
        <Sidebar />
        <section className="min-w-0 flex-1">
          <header className="border-b border-slate-800 px-6 py-5 md:px-10">
            <Link href="/engine/campaigns" className="text-sm text-slate-400 hover:text-white">
              ← Campaigns
            </Link>
            {detail.data && (
              <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h1 className="text-2xl font-semibold">{detail.data.campaign.name}</h1>
                  <p className="mt-1 text-sm text-slate-400">{detail.data.campaign.summary}</p>
                </div>
                <div className="flex items-center gap-3">
                  <StatusBadge status={detail.data.campaign.status} />
                  {canManage && detail.data.campaign.status === "active" && (
                    <button
                      onClick={() => toggle.mutate("pause")}
                      disabled={toggle.isPending}
                      className="rounded-lg border border-slate-700 px-3 py-1.5 text-sm hover:bg-slate-800"
                    >
                      Pause sending
                    </button>
                  )}
                  {canManage && detail.data.campaign.status === "paused" && (
                    <button
                      onClick={() => toggle.mutate("resume")}
                      disabled={toggle.isPending}
                      className="rounded-lg border border-slate-700 px-3 py-1.5 text-sm hover:bg-slate-800"
                    >
                      Resume
                    </button>
                  )}
                </div>
              </div>
            )}
          </header>
          <div className="space-y-8 p-6 md:p-10">
            {detail.isPending ? (
              <p className="text-sm text-slate-400">Loading…</p>
            ) : detail.isError ? (
              <p className="text-sm text-red-300">
                {errorMessage(detail.error, "Unable to load the campaign.")}
              </p>
            ) : (
              <>
                {toggle.error && (
                  <p className="text-sm text-red-300">
                    {errorMessage(toggle.error, "Unable to change the campaign.")}
                  </p>
                )}
                <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
                  <Stat label="Recipients" value={detail.data.campaign.recipients} />
                  <Stat label="Waiting" value={detail.data.campaign.scheduled} />
                  <Stat label="Sent" value={detail.data.campaign.sent} />
                  <Stat
                    label="Replied"
                    value={detail.data.campaign.replied}
                    hint={rate(detail.data.campaign.replied, detail.data.campaign.sent)}
                  />
                  <Stat label="Interested" value={detail.data.campaign.interested} />
                  <Stat label="Opted out" value={detail.data.campaign.optedOut} />
                  <Stat label="Bounced" value={detail.data.campaign.bounced} />
                </div>
                <p className="text-xs text-slate-500">
                  At most {detail.data.campaign.daily_send_limit} emails per day. Test deliveries
                  are not counted as sent.
                </p>

                <section>
                  <h2 className="font-semibold">Messages</h2>
                  <div className="mt-3 overflow-x-auto rounded-xl border border-slate-800">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-slate-900 text-xs uppercase text-slate-400">
                        <tr>
                          <th className="px-4 py-3">Business</th>
                          <th className="px-4 py-3">To</th>
                          <th className="px-4 py-3">Subject</th>
                          <th className="px-4 py-3">Email</th>
                          <th className="px-4 py-3">Prospect</th>
                          <th className="px-4 py-3">Sent</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800">
                        {detail.data.messages.map((message) => (
                          <tr key={message.id}>
                            <td className="px-4 py-3">
                              <Link
                                href={`/engine/prospects/${message.prospect_company_id}`}
                                className="hover:underline"
                              >
                                {message.company}
                              </Link>
                            </td>
                            <td className="px-4 py-3 text-slate-300">{message.to_email}</td>
                            <td className="px-4 py-3 text-slate-300">{message.subject}</td>
                            <td className="px-4 py-3">
                              <StatusBadge status={message.status} />
                              {message.test_delivery && (
                                <p className="mt-1 text-xs text-amber-300">test delivery</p>
                              )}
                              {message.status_reason && (
                                <p className="mt-1 max-w-xs text-xs text-slate-500">
                                  {message.status_reason}
                                </p>
                              )}
                            </td>
                            <td className="px-4 py-3">
                              <StatusBadge status={message.stage} />
                            </td>
                            <td className="px-4 py-3 text-xs text-slate-400">
                              {formatDateTime(message.sent_at)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>

                <section>
                  <h2 className="font-semibold">Replies and events</h2>
                  {detail.data.events.length === 0 ? (
                    <p className="mt-2 text-sm text-slate-400">Nothing yet.</p>
                  ) : (
                    <ul className="mt-3 space-y-3">
                      {detail.data.events.map((event) => (
                        <li
                          key={event.id}
                          className="rounded-xl border border-slate-800 bg-slate-900 p-4 text-sm"
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <StatusBadge status={event.classification ?? event.type} />
                            <span className="text-slate-300">
                              {event.company ?? event.from_email}
                            </span>
                            <span className="text-xs text-slate-500">
                              {formatDateTime(event.received_at)}
                            </span>
                          </div>
                          {event.body_excerpt && (
                            <p className="mt-2 whitespace-pre-line text-slate-400">
                              {event.body_excerpt.slice(0, 400)}
                            </p>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
