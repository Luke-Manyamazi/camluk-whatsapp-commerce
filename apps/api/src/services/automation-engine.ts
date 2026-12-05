import { getAutomationRules, type AutomationRule } from "./automation.js";
export interface AutomationMatchResult {
  matched: boolean;
  rule: AutomationRule | null;
  responseText: string | null;
  actionType: AutomationRule["action_type"] | null;
  actionConfig: Record<string, unknown>;
}
export function normalizeAutomationText(text: string): string {
  return text.trim().toLowerCase().replace(/\s+/g, " ");
}
export function automationRuleMatches(inputText: string, rule: AutomationRule): boolean {
  if (!rule.enabled || rule.keywords.length === 0) return false;
  const input = normalizeAutomationText(inputText);
  const matches = (keyword: string, type: AutomationRule["match_type"]): boolean => {
    const k = normalizeAutomationText(keyword);
    if (!k) return false;
    if (type === "exact") return input === k;
    return input.includes(k);
  };
  switch (rule.match_type) {
    case "any":
    case "contains":
      return rule.keywords.some((k) => matches(k, rule.match_type));
    case "all":
      return rule.keywords.every((k) => matches(k, "all"));
    case "exact":
      return rule.keywords.some((k) => matches(k, "exact"));
    default:
      return false;
  }
}
export async function evaluateAutomationRules(
  businessId: string,
  inputText: string,
): Promise<AutomationMatchResult> {
  const normalizedInput = normalizeAutomationText(inputText);
  if (!normalizedInput)
    return { matched: false, rule: null, responseText: null, actionType: null, actionConfig: {} };
  const rules = await getAutomationRules(businessId);
  for (const rule of rules) {
    if (!automationRuleMatches(normalizedInput, rule)) continue;
    return {
      matched: true,
      rule,
      responseText: rule.response_text,
      actionType: rule.action_type,
      actionConfig: rule.action_config,
    };
  }
  return { matched: false, rule: null, responseText: null, actionType: null, actionConfig: {} };
}
