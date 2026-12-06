"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import StatusBadge from "@/components/engine/StatusBadge";
import { apiFetch } from "@/lib/api";
import { rate, type CampaignSummary } from "@/lib/campaigns";
import { formatDateTime } from "@/lib/engine";
import { errorMessage } from "@/lib/query";

export default function CampaignsPage() {
  const campaigns = useQuery({
    queryKey: ["engine", "campaigns"],
    queryFn: () => apiFetch<{ campaigns: CampaignSummary[] }>("/api/engine/campaigns"),
    refetchInterval: 30_000,
  });

  return (
    <div>
      <div>
        <section className="min-w-0">
          <header className="px-4 pt-6 md:px-8 md:pt-8">
            <h1 className="text-2xl font-bold text-fg md:text-[28px]">Campaigns</h1>
            <p className="mt-1 text-sm text-fg-muted">
              What each approved campaign sent and what came back.
            </p>
          </header>
          <div className="p-4 md:p-8">
            {campaigns.isPending ? (
              <p className="text-sm text-fg-muted">Loading…</p>
            ) : campaigns.isError ? (
              <p className="text-sm text-danger">
                {errorMessage(campaigns.error, "Unable to load campaigns.")}
              </p>
            ) : campaigns.data.campaigns.length === 0 ? (
              <p className="text-sm text-fg-muted">
                No campaigns yet. Run an objective in AI Engine; its campaign appears here once
                proposed.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-line">
                <table className="w-full text-left text-sm">
                  <thead className="bg-surface text-xs uppercase text-fg-muted">
                    <tr>
                      <th className="px-4 py-3">Campaign</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Recipients</th>
                      <th className="px-4 py-3 text-right">Sent</th>
                      <th className="px-4 py-3 text-right">Replied</th>
                      <th className="px-4 py-3 text-right">Interested</th>
                      <th className="px-4 py-3 text-right">Opted out</th>
                      <th className="px-4 py-3 text-right">Bounced</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {campaigns.data.campaigns.map((campaign) => (
                      <tr key={campaign.id} className="hover:bg-surface/60">
                        <td className="px-4 py-3">
                          <Link
                            href={`/engine/campaigns/${campaign.id}`}
                            className="font-medium hover:underline"
                          >
                            {campaign.name}
                          </Link>
                          <p className="text-xs text-fg-subtle">
                            {formatDateTime(campaign.created_at)}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge status={campaign.status} />
                        </td>
                        <td className="px-4 py-3 text-right">{campaign.recipients}</td>
                        <td className="px-4 py-3 text-right">{campaign.sent}</td>
                        <td className="px-4 py-3 text-right">
                          {campaign.replied}{" "}
                          <span className="text-xs text-fg-subtle">
                            {rate(campaign.replied, campaign.sent)}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">{campaign.interested}</td>
                        <td className="px-4 py-3 text-right">{campaign.optedOut}</td>
                        <td className="px-4 py-3 text-right">{campaign.bounced}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
