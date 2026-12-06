import test from "node:test";
import assert from "node:assert/strict";
import { AUTOMATION_TEMPLATES, isRecommended, renderTemplateText } from "./automation-templates.js";
import { classifyUpdate, ruleSnapshot } from "../services/automation-governance.js";
import type { AutomationRule } from "../services/automation.js";

const byKey = (key: string) => AUTOMATION_TEMPLATES.find((t) => t.key === key)!;

test("template keys and names are unique", () => {
  assert.equal(new Set(AUTOMATION_TEMPLATES.map((t) => t.key)).size, AUTOMATION_TEMPLATES.length);
  assert.equal(
    new Set(AUTOMATION_TEMPLATES.map((t) => t.name.toLowerCase())).size,
    AUTOMATION_TEMPLATES.length,
  );
});

test("renderTemplateText fills the profile and drops lines with missing values", () => {
  const text = byKey("hours_location").responseText;
  assert.equal(
    renderTemplateText(text, { name: "Savanna", city: "Harare", country: "Zimbabwe" }),
    "Savanna is based in Harare, Zimbabwe.",
  );
  assert.equal(
    renderTemplateText(text, {
      name: "Savanna",
      city: "Harare",
      phone: "+263 77 000 0000",
      website: "https://savanna.co.zw",
    }),
    "Savanna is based in Harare.\nCall us on +263 77 000 0000 for today's opening hours.\nMore details: https://savanna.co.zw",
  );
  assert.equal(renderTemplateText(null, { name: "x" }), null);
});

test("isRecommended matches industry words and treats 'all' as universal", () => {
  assert.equal(isRecommended(byKey("pricing"), null), true);
  assert.equal(isRecommended(byKey("delivery"), "Hardware & building supplies"), true);
  assert.equal(isRecommended(byKey("enrolment"), "Hardware & building supplies"), false);
  assert.equal(isRecommended(byKey("enrolment"), "Education"), true);
  assert.equal(isRecommended(byKey("delivery"), null), false);
});

const rule = (over: Partial<AutomationRule> = {}): AutomationRule => ({
  id: "r1",
  business_id: "b1",
  name: "Pricing",
  description: null,
  enabled: true,
  priority: 10,
  match_type: "any",
  keywords: ["price"],
  response_text: "Hi",
  action_type: "send_reply",
  action_config: {},
  created_at: "",
  updated_at: "",
  ...over,
});

test("classifyUpdate distinguishes toggles, edits and no-ops", () => {
  assert.equal(classifyUpdate(rule(), rule({ enabled: false })), "disabled");
  assert.equal(classifyUpdate(rule({ enabled: false }), rule()), "enabled");
  assert.equal(classifyUpdate(rule(), rule({ keywords: ["price", "cost"] })), "updated");
  assert.equal(classifyUpdate(rule(), rule({ enabled: false, priority: 5 })), "updated");
  assert.equal(classifyUpdate(rule(), rule({ updated_at: "later" })), null);
  assert.equal(ruleSnapshot(null), null);
});
