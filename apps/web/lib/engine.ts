"use client";

import { useQuery } from "@tanstack/react-query";
import { apiFetch, getActiveBusinessId } from "@/lib/api";

export type ObjectiveStatus =
  "planning" | "running" | "awaiting_approval" | "completed" | "failed" | "cancelled";

export type TaskStatus =
  | "queued"
  | "running"
  | "waiting"
  | "awaiting_approval"
  | "succeeded"
  | "failed"
  | "dead"
  | "cancelled";

export interface ObjectiveSummary {
  id: string;
  text: string;
  status: ObjectiveStatus;
  created_at: string;
  completed_at: string | null;
  tasks_total: number;
  tasks_succeeded: number;
  approvals_pending: number;
  /** What the signed-in user may do with it now (absent in the demo). */
  actions?: ObjectiveAction[];
}

export type ObjectiveAction = "retry" | "restart" | "cancel" | "delete";

export interface EngineTask {
  id: string;
  agent_key: string;
  title: string;
  status: TaskStatus;
  attempts: number;
  max_attempts: number;
  output: { text?: string; toolCalls?: number; tokens?: number } | null;
  error: string | null;
  cost_tokens: number;
  started_at: string | null;
  finished_at: string | null;
  run_after: string;
}

export interface Approval {
  id: string;
  objective_id: string | null;
  objective_text?: string | null;
  action_type: string;
  risk_class: string;
  required_role: "admin" | "owner";
  summary: string;
  payload: unknown;
  status: "pending" | "approved" | "rejected" | "expired" | "superseded";
  requested_by_agent: string | null;
  decided_at: string | null;
  decision_note: string | null;
  expires_at: string;
  created_at: string;
}

export interface TaskEvent {
  id: string;
  type: string;
  payload: Record<string, unknown>;
  created_at: string;
}

export const AGENT_NAMES: Record<string, string> = {
  market_researcher: "Market Researcher",
  web_researcher: "Web Researcher",
  business_analyst: "Business Analyst",
  qualifier: "Qualifier",
  solution_matcher: "Solution Matcher",
  copywriter: "Copywriter",
  outreach_manager: "Outreach Manager",
  performance_analyst: "Performance Analyst",
};

export const ACTIVE_STATUSES: ObjectiveStatus[] = ["planning", "running"];

type Membership = { id: string; role: "owner" | "admin" | "member"; status: string };

/** The signed-in user's role in the active business (drives which actions are shown). */
export function useActiveRole() {
  const query = useQuery({
    queryKey: ["businesses", "memberships"],
    queryFn: () => apiFetch<{ businesses: Membership[] }>("/api/businesses"),
    staleTime: 5 * 60_000,
  });
  const activeId = getActiveBusinessId();
  const businesses = query.data?.businesses ?? [];
  const active =
    businesses.find((business) => business.id === activeId && business.status === "active") ??
    businesses.find((business) => business.status === "active");
  return active?.role ?? null;
}

export function canApprove(role: string | null, required: "admin" | "owner") {
  return required === "owner" ? role === "owner" : role === "owner" || role === "admin";
}

export function formatDateTime(value: string | null) {
  return value
    ? new Date(value).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })
    : "—";
}

export interface ProspectSummary {
  id: string;
  name: string;
  primary_domain: string | null;
  website_url: string | null;
  city: string | null;
  industry: string | null;
  status: string;
  source: string;
  summary: string | null;
  evidence_count: number;
  contact_count: number;
  created_at: string;
}

export interface Evidence {
  id: string;
  source_url: string;
  fetched_at: string;
  http_status: number | null;
  robots_allowed: boolean;
  excerpt: string | null;
  extracted_fields: { title?: string | null; description?: string | null };
}

export interface ProspectContact {
  id: string;
  name: string | null;
  role: string | null;
  email: string | null;
  email_type: string | null;
  phone: string | null;
  source_evidence_id: string | null;
  lawful_basis: string;
  retention_until: string;
}

export interface NeedSignal {
  signal: string;
  note: string;
  evidenceId: string;
}
