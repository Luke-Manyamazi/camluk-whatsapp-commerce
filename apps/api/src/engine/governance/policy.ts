/**
 * Central policy gate (docs/ai-engine/05 §5.4, ADR-0003). Every tool call is evaluated
 * here before it runs. Pure function: all facts are gathered by the caller.
 */

export type RiskClass =
  "read" | "internal_write" | "external_read" | "external_write" | "sensitive";
export type PermissionMode = "allow" | "require_approval" | "deny";
export type ApproverRole = "admin" | "owner";

export interface PolicyInput {
  toolKey: string;
  riskClass: RiskClass;
  /** The tool exists and its handler is enabled. */
  toolEnabled: boolean;
  /** The business's effective grant for this agent; null when the agent has no grant. */
  grant: PermissionMode | null;
  /** The task or business budget is exhausted. */
  budgetExceeded?: boolean;
  /** Facts for external_write tools (sending). */
  outbound?: {
    inApprovedCampaign: boolean;
    contentMatchesApproval: boolean;
    recipientSuppressed: boolean;
    limitReached: boolean;
  };
  /** Facts for external_read tools (fetching). */
  fetch?: {
    robotsAllowed: boolean;
    domainBlocked: boolean;
    rateLimited: boolean;
  };
}

export type PolicyDecision =
  | { decision: "allow"; reason: string }
  | { decision: "require_approval"; reason: string; requiredRole: ApproverRole }
  | { decision: "deny"; reason: string };

export function evaluatePolicy(input: PolicyInput): PolicyDecision {
  if (!input.toolEnabled) return { decision: "deny", reason: "tool_disabled" };
  if (input.grant === null) return { decision: "deny", reason: "not_granted" };
  if (input.grant === "deny") return { decision: "deny", reason: "denied_by_business" };
  if (input.budgetExceeded) return { decision: "deny", reason: "budget_exceeded" };

  // Money, contracts and critical configuration always need the owner.
  if (input.riskClass === "sensitive") {
    return { decision: "require_approval", reason: "sensitive_action", requiredRole: "owner" };
  }

  if (input.riskClass === "external_write") {
    const outbound = input.outbound;
    if (!outbound) return { decision: "deny", reason: "missing_outbound_context" };
    if (outbound.recipientSuppressed) return { decision: "deny", reason: "recipient_suppressed" };
    if (outbound.limitReached) return { decision: "deny", reason: "send_limit_reached" };
  }

  if (input.grant === "require_approval") {
    return {
      decision: "require_approval",
      reason: "business_requires_approval",
      requiredRole: "admin",
    };
  }

  if (input.riskClass === "external_write") {
    const outbound = input.outbound!;
    if (!outbound.inApprovedCampaign) {
      return {
        decision: "require_approval",
        reason: "outside_approved_campaign",
        requiredRole: "admin",
      };
    }
    if (!outbound.contentMatchesApproval) {
      return {
        decision: "require_approval",
        reason: "content_changed_since_approval",
        requiredRole: "admin",
      };
    }
    return { decision: "allow", reason: "within_approved_campaign" };
  }

  if (input.riskClass === "external_read") {
    const fetch = input.fetch;
    if (!fetch) return { decision: "deny", reason: "missing_fetch_context" };
    if (fetch.domainBlocked) return { decision: "deny", reason: "domain_blocked" };
    if (!fetch.robotsAllowed) return { decision: "deny", reason: "robots_disallowed" };
    if (fetch.rateLimited) return { decision: "deny", reason: "rate_limited" };
    return { decision: "allow", reason: "permitted_fetch" };
  }

  return { decision: "allow", reason: "internal_action" };
}
