import test from "node:test";
import assert from "node:assert/strict";
import {
  automationRuleMatches,
  automationWords,
  fallbackAllowed,
  keywordMatchesWords,
  normalizeAutomationText,
  selectAutomationRule,
} from "./automation-engine.js";
import type { AutomationRule } from "./automation.js";

function rule(overrides: Partial<AutomationRule> = {}): AutomationRule {
  return {
    id: "rule-1",
    business_id: "business-1",
    name: "Website enquiry",
    description: null,
    enabled: true,
    priority: 10,
    match_type: "any",
    keywords: ["website", "web design"],
    response_text: "Thanks",
    action_type: "send_reply",
    action_config: {},
    created_at: "",
    updated_at: "",
    ...overrides,
  };
}

test("normalizes whitespace and case", () => {
  assert.equal(normalizeAutomationText("  I   Need a WEBSITE  "), "i need a website");
});
test("matches any keyword", () => {
  assert.equal(automationRuleMatches("I need a website for my business", rule()), true);
  assert.equal(automationRuleMatches("Tell me about your prices", rule()), false);
});
test("requires every keyword for all matching", () => {
  const r = rule({ match_type: "all", keywords: ["website", "business"] });
  assert.equal(automationRuleMatches("I need a website for my business", r), true);
  assert.equal(automationRuleMatches("I need a website", r), false);
});
test("exact matching is case and whitespace insensitive", () => {
  const r = rule({ match_type: "exact", keywords: ["need a website"] });
  assert.equal(automationRuleMatches(" NEED A   WEBSITE ", r), true);
  assert.equal(automationRuleMatches("I need a website", r), false);
});
test("contains matching supports phrases", () => {
  const r = rule({ match_type: "contains", keywords: ["web development"] });
  assert.equal(automationRuleMatches("Can you quote web development for me?", r), true);
});
test("disabled and empty rules never match", () => {
  assert.equal(automationRuleMatches("website", rule({ enabled: false })), false);
  assert.equal(automationRuleMatches("website", rule({ keywords: [] })), false);
});

test("whole-word matching: 'hi' matches greetings but not words that contain it", () => {
  const greeting = rule({ keywords: ["hi", "hello"] });
  for (const text of ["Hi", "hi!", "Hi there", "oh hi 👋", "HELLO, anyone?"])
    assert.equal(automationRuleMatches(text, greeting), true, text);
  for (const text of ["this", "which one", "shipping cost", "history", "his car"])
    assert.equal(automationRuleMatches(text, greeting), false, text);
});

test("4+ letter keywords also match plurals; short ones don't", () => {
  assert.equal(keywordMatchesWords(automationWords("what are your prices?"), "price"), true);
  assert.equal(keywordMatchesWords(automationWords("two websites please"), "website"), true);
  assert.equal(keywordMatchesWords(automationWords("his"), "hi"), false);
});

test("phrases and punctuation", () => {
  const r = rule({ keywords: ["how much"] });
  assert.equal(automationRuleMatches("How much?", r), true);
  assert.equal(automationRuleMatches("how... much", r), true);
  assert.equal(automationRuleMatches("showmuch", r), false);
});

test("exact matching ignores surrounding punctuation", () => {
  const r = rule({ match_type: "exact", keywords: ["hi"] });
  assert.equal(automationRuleMatches("Hi!", r), true);
  assert.equal(automationRuleMatches("hi there", r), false);
});

test("contains keeps the old inside-a-word behaviour", () => {
  const r = rule({ match_type: "contains", keywords: ["hi"] });
  assert.equal(automationRuleMatches("this", r), true);
});

const fallback = rule({
  id: "fallback",
  name: "Welcome",
  match_type: "fallback",
  keywords: [],
  priority: 0,
});
const pricing = rule({ id: "pricing", name: "Pricing", keywords: ["price"], priority: 50 });

test("fallback rules never match by keyword", () => {
  assert.equal(automationRuleMatches("anything", fallback), false);
});

test("keyword rules win over the fallback", () => {
  const result = selectAutomationRule([pricing, fallback], "price please", { allowFallback: true });
  assert.equal(result.rule?.id, "pricing");
  assert.equal(result.fallback, undefined);
});

test("fallback answers only when allowed and nothing else matched", () => {
  const allowed = selectAutomationRule([pricing, fallback], "Hi", { allowFallback: true });
  assert.equal(allowed.rule?.id, "fallback");
  assert.equal(allowed.fallback, true);
  assert.equal(selectAutomationRule([pricing, fallback], "Hi").matched, false);
  assert.equal(
    selectAutomationRule([pricing, { ...fallback, enabled: false }], "Hi", { allowFallback: true })
      .matched,
    false,
  );
  assert.equal(selectAutomationRule([fallback], "   ", { allowFallback: true }).matched, false);
});

test("fallback stays quiet for 24 hours after the business last replied", () => {
  const now = new Date("2026-12-07T15:00:00Z");
  assert.equal(fallbackAllowed(null, now), true);
  assert.equal(fallbackAllowed("2026-12-07T14:00:00Z", now), false);
  assert.equal(fallbackAllowed("2026-12-06T14:59:00Z", now), true);
  assert.equal(fallbackAllowed("not a date", now), true);
});
