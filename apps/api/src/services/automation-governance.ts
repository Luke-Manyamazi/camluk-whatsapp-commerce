import { supabase } from "../lib/supabase.js";
import type { AutomationRule } from "./automation.js";

export type RuleChangeAction =
  "created" | "updated" | "deleted" | "enabled" | "disabled" | "reply_edited" | "template_applied";

export type Actor = { userId: string | null; email: string | null; kind: "platform" | "business" };

/** The parts of a rule that change behaviour; stored as before/after in the change log. */
export function ruleSnapshot(rule: AutomationRule | null | undefined) {
  if (!rule) return null;
  return {
    name: rule.name,
    description: rule.description,
    enabled: rule.enabled,
    priority: rule.priority,
    match_type: rule.match_type,
    keywords: rule.keywords,
    response_text: rule.response_text,
    action_type: rule.action_type,
  };
}

/** Classifies an update: a pure on/off toggle is logged as enabled/disabled. */
export function classifyUpdate(
  before: AutomationRule,
  after: AutomationRule,
): RuleChangeAction | null {
  const a = ruleSnapshot(before)!;
  const b = ruleSnapshot(after)!;
  const changed = (Object.keys(a) as (keyof typeof a)[]).filter(
    (key) => JSON.stringify(a[key]) !== JSON.stringify(b[key]),
  );
  if (changed.length === 0) return null;
  if (changed.length === 1 && changed[0] === "enabled") return b.enabled ? "enabled" : "disabled";
  return "updated";
}

/**
 * Records a rule change. Failures are logged rather than thrown, so a missing table (migration
 * not yet applied) never blocks the change itself.
 */
export async function recordRuleChange(input: {
  businessId: string;
  rule: AutomationRule | null;
  before?: AutomationRule | null;
  action: RuleChangeAction;
  actor: Actor;
}): Promise<void> {
  const subject = input.rule ?? input.before;
  if (!subject) return;
  const { error } = await supabase.from("automation_rule_changes").insert({
    business_id: input.businessId,
    rule_id: subject.id,
    rule_name: subject.name,
    action: input.action,
    actor_user_id: input.actor.userId,
    actor_email: input.actor.email,
    actor_kind: input.actor.kind,
    before: ruleSnapshot(input.before ?? null),
    after: input.action === "deleted" ? null : ruleSnapshot(input.rule),
  });
  if (error) console.error("Failed to record automation rule change:", error.message);
}

export async function listRuleChanges(businessId: string, limit = 50) {
  const { data, error } = await supabase
    .from("automation_rule_changes")
    .select("id, rule_id, rule_name, action, actor_email, actor_kind, before, after, created_at")
    .eq("business_id", businessId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return data ?? [];
}

export const REQUEST_STATUSES = ["open", "in_progress", "done", "declined"] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

const REQUEST_COLUMNS =
  "id, business_id, rule_id, requester_email, message, status, resolution_note, resolved_at, created_at, updated_at";

export async function createChangeRequest(input: {
  businessId: string;
  ruleId: string | null;
  message: string;
  actor: Actor;
}) {
  const { data, error } = await supabase
    .from("automation_change_requests")
    .insert({
      business_id: input.businessId,
      rule_id: input.ruleId,
      message: input.message,
      requested_by: input.actor.userId,
      requester_email: input.actor.email,
    })
    .select(REQUEST_COLUMNS)
    .single();
  if (error) throw error;
  return data;
}

export async function listChangeRequests(filter: {
  businessId?: string;
  statuses?: readonly RequestStatus[];
  limit?: number;
}) {
  let query = supabase
    .from("automation_change_requests")
    .select(`${REQUEST_COLUMNS}, businesses(name)`)
    .order("created_at", { ascending: false })
    .limit(filter.limit ?? 50);
  if (filter.businessId) query = query.eq("business_id", filter.businessId);
  if (filter.statuses) query = query.in("status", filter.statuses as RequestStatus[]);
  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []).map(({ businesses, ...row }) => ({
    ...row,
    business_name: (businesses as { name?: string } | null)?.name ?? null,
  }));
}

export async function updateChangeRequest(input: {
  businessId: string;
  requestId: string;
  status: RequestStatus;
  resolutionNote: string | null;
  actor: Actor;
}) {
  const resolved = input.status === "done" || input.status === "declined";
  const { data, error } = await supabase
    .from("automation_change_requests")
    .update({
      status: input.status,
      resolution_note: input.resolutionNote,
      resolved_by: resolved ? input.actor.userId : null,
      resolved_at: resolved ? new Date().toISOString() : null,
    })
    .eq("id", input.requestId)
    .eq("business_id", input.businessId)
    .select(REQUEST_COLUMNS)
    .maybeSingle();
  if (error) throw error;
  return data;
}
