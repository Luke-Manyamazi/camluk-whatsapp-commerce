"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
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
    <div className="rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)] p-4">
      <p className="text-xs uppercase text-fg-muted">{label}</p>
      <p className="mt-1 text-2xl font-semibold">{value}</p>
      {hint && <p className="text-xs text-fg-subtle">{hint}</p>}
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
    <div>
      <div>
        <section className="min-w-0">
          <header className="px-4 pt-6 md:px-8 md:pt-8">
            <Link href="/engine/campaigns" className="text-sm text-fg-muted hover:text-fg">
              ← Campaigns
            </Link>
            {detail.data && (
              <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h1 className="text-2xl font-bold text-fg md:text-[28px]">
                    {detail.data.campaign.name}
                  </h1>
                  <p className="mt-1 text-sm text-fg-muted">{detail.data.campaign.summary}</p>
                </div>
                <div className="flex items-center gap-3">
                  <StatusBadge status={detail.data.campaign.status} />
                  {canManage && detail.data.campaign.status === "active" && (
                    <button
                      onClick={() => toggle.mutate("pause")}
                      disabled={toggle.isPending}
                      className="rounded-lg border border-line-strong px-3 py-1.5 text-sm hover:bg-surface-2"
                    >
                      Pause sending
                    </button>
                  )}
                  {canManage && detail.data.campaign.status === "paused" && (
                    <button
                      onClick={() => toggle.mutate("resume")}
                      disabled={toggle.isPending}
                      className="rounded-lg border border-line-strong px-3 py-1.5 text-sm hover:bg-surface-2"
                    >
                      Resume
                    </button>
                  )}
                </div>
              </div>
            )}
          </header>
          <div className="space-y-8 p-4 md:p-8">
            {detail.isPending ? (
              <p className="text-sm text-fg-muted">Loading…</p>
            ) : detail.isError ? (
              <p className="text-sm text-danger">
                {errorMessage(detail.error, "Unable to load the campaign.")}
              </p>
            ) : (
              <>
                {toggle.error && (
                  <p className="text-sm text-danger">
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
                <p className="text-xs text-fg-subtle">
                  At most {detail.data.campaign.daily_send_limit} emails per day. Test deliveries
                  are not counted as sent.
                </p>

                <section>
                  <h2 className="font-semibold">Messages</h2>
                  <div className="mt-3 overflow-x-auto rounded-xl border border-line">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-surface text-xs uppercase text-fg-muted">
                        <tr>
                          <th className="px-4 py-3">Business</th>
                          <th className="px-4 py-3">To</th>
                          <th className="px-4 py-3">Subject</th>
                          <th className="px-4 py-3">Email</th>
                          <th className="px-4 py-3">Prospect</th>
                          <th className="px-4 py-3">Sent</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line">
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
                            <td className="px-4 py-3 text-fg-soft">{message.to_email}</td>
                            <td className="px-4 py-3 text-fg-soft">{message.subject}</td>
                            <td className="px-4 py-3">
                              <StatusBadge status={message.status} />
                              {message.test_delivery && (
                                <p className="mt-1 text-xs text-warning">test delivery</p>
                              )}
                              {message.status_reason && (
                                <p className="mt-1 max-w-xs text-xs text-fg-subtle">
                                  {message.status_reason}
                                </p>
                              )}
                            </td>
                            <td className="px-4 py-3">
                              <StatusBadge status={message.stage} />
                            </td>
                            <td className="px-4 py-3 text-xs text-fg-muted">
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
                    <p className="mt-2 text-sm text-fg-muted">Nothing yet.</p>
                  ) : (
                    <ul className="mt-3 space-y-3">
                      {detail.data.events.map((event) => (
                        <li
                          key={event.id}
                          className="rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)] p-4 text-sm"
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <StatusBadge status={event.classification ?? event.type} />
                            <span className="text-fg-soft">
                              {event.company ?? event.from_email}
                            </span>
                            <span className="text-xs text-fg-subtle">
                              {formatDateTime(event.received_at)}
                            </span>
                          </div>
                          {event.body_excerpt && (
                            <p className="mt-2 whitespace-pre-line text-fg-muted">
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
    </div>
  );
}
