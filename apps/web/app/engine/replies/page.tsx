"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Sidebar from "@/components/Sidebar";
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
    <li className="rounded-xl border border-slate-800 bg-slate-900 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-medium">{reply.company ?? reply.from_email}</p>
          <p className="text-xs text-slate-500">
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
            <span className="text-xs text-slate-500">by {reply.classified_by}</span>
          )}
        </div>
      </div>
      {reply.subject && <p className="mt-3 text-sm text-slate-300">{reply.subject}</p>}
      {reply.body_excerpt && (
        <p className="mt-2 whitespace-pre-line text-sm text-slate-400">{reply.body_excerpt}</p>
      )}
      {!reply.handled && (
        <div className="mt-4 flex flex-wrap gap-2">
          {REPLY_CLASSES.map((option) => (
            <button
              key={option.value}
              disabled={review.isPending}
              onClick={() => review.mutate({ classification: option.value, handled: true })}
              className={`rounded-lg border px-3 py-1.5 text-sm hover:bg-slate-800 ${
                reply.classification === option.value ? "border-white" : "border-slate-700"
              }`}
            >
              {option.label}
            </button>
          ))}
          <button
            disabled={review.isPending}
            onClick={() => review.mutate({ handled: true })}
            className="rounded-lg px-3 py-1.5 text-sm text-slate-400 hover:text-white"
          >
            Mark handled
          </button>
        </div>
      )}
      {review.error && (
        <p className="mt-2 text-sm text-red-300">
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
    <main className="min-h-screen bg-slate-950 text-white">
      <div className="flex min-h-screen">
        <Sidebar />
        <section className="min-w-0 flex-1">
          <header className="border-b border-slate-800 px-6 py-5 md:px-10">
            <h1 className="text-2xl font-semibold">Replies</h1>
            <p className="mt-1 text-sm text-slate-400">
              Interested and unclear replies wait here. Interested replies are already in Leads;
              choosing Unsubscribe stops all email to that address.
            </p>
          </header>
          <div className="space-y-6 p-6 md:p-10">
            <div className="flex gap-2">
              {(["open", "all"] as const).map((value) => (
                <button
                  key={value}
                  onClick={() => setFilter(value)}
                  className={`rounded-lg px-3 py-1.5 text-sm capitalize ${
                    filter === value
                      ? "bg-white text-slate-950"
                      : "border border-slate-700 text-slate-300"
                  }`}
                >
                  {value === "open" ? "To review" : "All"}
                </button>
              ))}
            </div>
            {replies.isPending ? (
              <p className="text-sm text-slate-400">Loading…</p>
            ) : replies.isError ? (
              <p className="text-sm text-red-300">
                {errorMessage(replies.error, "Unable to load replies.")}
              </p>
            ) : replies.data.replies.length === 0 ? (
              <p className="text-sm text-slate-400">Nothing to review.</p>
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
    </main>
  );
}
