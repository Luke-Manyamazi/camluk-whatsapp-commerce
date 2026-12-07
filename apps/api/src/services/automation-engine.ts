import { getAutomationRules, type AutomationRule } from "./automation.js";
export interface AutomationMatchResult {
  matched: boolean;
  rule: AutomationRule | null;
  responseText: string | null;
  actionType: AutomationRule["action_type"] | null;
  actionConfig: Record<string, unknown>;
  /** True when no keyword rule matched and the business's fallback rule answered. */
  fallback?: boolean;
}

const NO_MATCH: AutomationMatchResult = {
  matched: false,
  rule: null,
  responseText: null,
  actionType: null,
  actionConfig: {},
};

export function normalizeAutomationText(text: string): string {
  return text.trim().toLowerCase().replace(/\s+/g, " ");
}

/**
 * Lower-cases and reduces text to its words: punctuation and emoji become spaces, so
 * "Hi!" and "hi" are the same, and "how much?" matches the keyword "how much".
 */
export function automationWords(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Whole-word (or whole-phrase) match. "hi" matches "Hi", "hi there" and "oh hi!" but not
 * "this", "which" or "shipping". Keywords of four or more letters also match a plural
 * ending, so "price" matches "prices" and "website" matches "websites".
 */
export function keywordMatchesWords(words: string, keyword: string): boolean {
  const k = automationWords(keyword);
  if (!k || !words) return false;
  const plural = k.length >= 4 ? "(?:s|es)?" : "";
  return new RegExp(`(?:^| )${escapeRegExp(k)}${plural}(?: |$)`, "u").test(words);
}

export function automationRuleMatches(inputText: string, rule: AutomationRule): boolean {
  if (!rule.enabled || rule.match_type === "fallback" || rule.keywords.length === 0) return false;
  const words = automationWords(inputText);
  switch (rule.match_type) {
    case "any":
      return rule.keywords.some((k) => keywordMatchesWords(words, k));
    case "all":
      return rule.keywords.every((k) => keywordMatchesWords(words, k));
    case "exact":
      return rule.keywords.some((k) => {
        const exact = automationWords(k);
        return Boolean(exact) && words === exact;
      });
    case "contains": {
      // Legacy: the keyword may appear inside another word ("hi" matches "this").
      const input = normalizeAutomationText(inputText);
      return rule.keywords.some((k) => {
        const keyword = normalizeAutomationText(k);
        return Boolean(keyword) && input.includes(keyword);
      });
    }
    default:
      return false;
  }
}

function resultFor(rule: AutomationRule, fallback: boolean): AutomationMatchResult {
  return {
    matched: true,
    rule,
    responseText: rule.response_text,
    actionType: rule.action_type,
    actionConfig: rule.action_config,
    ...(fallback ? { fallback: true } : {}),
  };
}

/**
 * Picks the rule for a message from rules already sorted by priority (highest first).
 * Keyword rules always win. A fallback rule answers only when nothing else matched and
 * the caller allows it (e.g. not in the middle of a live conversation).
 */
export function selectAutomationRule(
  rules: AutomationRule[],
  inputText: string,
  options: { allowFallback?: boolean } = {},
): AutomationMatchResult {
  if (!normalizeAutomationText(inputText)) return NO_MATCH;
  const keywordRule = rules.find((rule) => automationRuleMatches(inputText, rule));
  if (keywordRule) return resultFor(keywordRule, false);
  if (!options.allowFallback) return NO_MATCH;
  const fallbackRule = rules.find((rule) => rule.enabled && rule.match_type === "fallback");
  return fallbackRule ? resultFor(fallbackRule, true) : NO_MATCH;
}

export async function evaluateAutomationRules(
  businessId: string,
  inputText: string,
  options: { allowFallback?: boolean } = {},
): Promise<AutomationMatchResult> {
  if (!normalizeAutomationText(inputText)) return NO_MATCH;
  const rules = await getAutomationRules(businessId);
  return selectAutomationRule(rules, inputText, options);
}

/** How long after the business last replied before the fallback may answer again. */
export const FALLBACK_QUIET_HOURS = 24;

/**
 * The fallback only greets someone who hasn't had a reply recently, so it never talks over
 * a person who is already chatting with the customer.
 */
export function fallbackAllowed(lastOutboundAt: string | null, now: Date = new Date()): boolean {
  if (!lastOutboundAt) return true;
  const last = new Date(lastOutboundAt).getTime();
  if (Number.isNaN(last)) return true;
  return now.getTime() - last >= FALLBACK_QUIET_HOURS * 60 * 60 * 1000;
}
