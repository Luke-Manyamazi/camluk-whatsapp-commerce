"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import StatusBadge from "@/components/engine/StatusBadge";
import { apiFetch } from "@/lib/api";
import { REPLY_CLASSES, type OutreachEvent } from "@/lib/campaigns";
import { formatDateTime } from "@/lib/engine";
import { errorMessage } from "@/lib/query";

type Reply = OutreachEvent & { campaign_id: string | null; campaign: string | null };

function ReplyCard({ reply }: { reply: Reply }) {
  const queryClient = useQueryClient();
  const review = useMutation({
    mutationFn: (body: { classification?: string; handled?: boolean }) =>
      apiFetch(`/api/engine/replies/${reply.id}`, { method: "PATCH", body: JSON.stringify(body) }),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["engine", "replies"] });
      void queryClient.invalidateQueries({ queryKey: ["engine", "campaigns"] });
    },
  });
  return (
    <li className="rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)] p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-medium">{reply.company ?? reply.from_email}</p>
          <p className="text-xs text-fg-subtle">
            {reply.from_email} · {formatDateTime(reply.received_at)}
            {reply.campaign && reply.campaign_id && (
              <>
                {" · "}
                <Link href={`/engine/campaigns/${reply.campaign_id}`} className="hover:underline">
                  {reply.campaign}
                </Link>
              </>
            )}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {reply.classification && <StatusBadge status={reply.classification} />}
          {reply.classified_by && (
            <span className="text-xs text-fg-subtle">by {reply.classified_by}</span>
          )}
        </div>
      </div>
      {reply.subject && <p className="mt-3 text-sm text-fg-soft">{reply.subject}</p>}
      {reply.body_excerpt && (
        <p className="mt-2 whitespace-pre-line text-sm text-fg-muted">{reply.body_excerpt}</p>
      )}
      {!reply.handled && (
        <div className="mt-4 flex flex-wrap gap-2">
          {REPLY_CLASSES.map((option) => (
            <button
              key={option.value}
              disabled={review.isPending}
              onClick={() => review.mutate({ classification: option.value, handled: true })}
              className={`rounded-lg border px-3 py-1.5 text-sm hover:bg-surface-2 ${
                reply.classification === option.value ? "border-fg" : "border-line-strong"
              }`}
            >
              {option.label}
            </button>
          ))}
          <button
            disabled={review.isPending}
            onClick={() => review.mutate({ handled: true })}
            className="rounded-lg px-3 py-1.5 text-sm text-fg-muted hover:text-fg"
          >
            Mark handled
          </button>
        </div>
      )}
      {review.error && (
        <p className="mt-2 text-sm text-danger">
          {errorMessage(review.error, "Unable to update.")}
        </p>
      )}
    </li>
  );
}

export default function RepliesPage() {
  const [filter, setFilter] = useState<"open" | "all">("open");
  const replies = useQuery({
    queryKey: ["engine", "replies", filter],
    queryFn: () => apiFetch<{ replies: Reply[] }>(`/api/engine/replies?filter=${filter}`),
    refetchInterval: 30_000,
  });
  return (
    <div>
      <div>
        <section className="min-w-0">
          <header className="px-4 pt-6 md:px-8 md:pt-8">
            <h1 className="text-2xl font-bold text-fg md:text-[28px]">Replies</h1>
            <p className="mt-1 text-sm text-fg-muted">
              Interested and unclear replies wait here. Interested replies are already in Leads;
              choosing Unsubscribe stops all email to that address.
            </p>
          </header>
          <div className="space-y-6 p-4 md:p-8">
            <div className="flex gap-2">
              {(["open", "all"] as const).map((value) => (
                <button
                  key={value}
                  onClick={() => setFilter(value)}
                  className={`rounded-lg px-3 py-1.5 text-sm capitalize ${
                    filter === value
                      ? "bg-brand text-brand-fg"
                      : "border border-line-strong text-fg-soft"
                  }`}
                >
                  {value === "open" ? "To review" : "All"}
                </button>
              ))}
            </div>
            {replies.isPending ? (
              <p className="text-sm text-fg-muted">Loading…</p>
            ) : replies.isError ? (
              <p className="text-sm text-danger">
                {errorMessage(replies.error, "Unable to load replies.")}
              </p>
            ) : replies.data.replies.length === 0 ? (
              <p className="text-sm text-fg-muted">Nothing to review.</p>
            ) : (
              <ul className="space-y-4">
                {replies.data.replies.map((reply) => (
                  <ReplyCard key={reply.id} reply={reply} />
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
