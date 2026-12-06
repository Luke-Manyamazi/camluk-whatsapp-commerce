import test from "node:test";
import assert from "node:assert/strict";
import { inferServiceCategory, isServiceCategory } from "./service-categories.js";

test("inbound messages map to Camluk's website service categories", () => {
  const cases: Array<[string, string | null]> = [
    ["Can you build a WhatsApp bot so customers can order via WhatsApp?", "whatsapp-commerce"],
    ["My laptop is slow and the printer is not connecting", "it-support"],
    ["I need help with Microsoft 365 accounts", "it-support"],
    ["We need a new website for our salon", "web-development"],
    ["Looking for a stock system and dashboard for my shop", "business-software"],
    ["Can you automate our monthly reports with AI?", "ai-automation"],
    ["We want cloud hosting for our app", "ai-automation"],
    ["How much is the Introduction to Computers course?", "training"],
    ["Tell me about Chenesa", "ai-products"],
    ["Hello", null],
  ];
  for (const [text, expected] of cases) assert.equal(inferServiceCategory(text), expected, text);
});

test("legacy categories stay valid for existing leads", () => {
  assert.equal(isServiceCategory("cloud-deployment"), true);
  assert.equal(isServiceCategory("whatsapp-commerce"), true);
  assert.equal(isServiceCategory("made-up"), false);
});
