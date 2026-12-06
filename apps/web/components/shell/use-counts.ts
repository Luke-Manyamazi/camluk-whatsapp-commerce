"use client";

import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";

/** Pending approvals and open replies, for sidebar badges and notifications. */
export function useAttentionCounts(enabled = true) {
  const approvals = useQuery({
    queryKey: ["engine", "approvals", "pending"],
    queryFn: () => apiFetch<{ approvals: unknown[] }>("/api/engine/approvals?status=pending"),
    refetchInterval: 60_000,
    retry: false,
    enabled,
  });
  const replies = useQuery({
    queryKey: ["engine", "replies", "open"],
    queryFn: () => apiFetch<{ replies: unknown[] }>("/api/engine/replies?filter=open"),
    refetchInterval: 60_000,
    retry: false,
    enabled,
  });
  return {
    approvals: approvals.data?.approvals.length ?? 0,
    replies: replies.data?.replies.length ?? 0,
  };
}
