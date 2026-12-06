import test from "node:test";
import assert from "node:assert/strict";
import { checkPitch } from "./pitch-rules.js";
import { DEFAULT_GROWTH_PROFILE, growthProfileSchema } from "./profile.js";
import { scoreProspect, type ScoreRatings } from "./scoring.js";

const profile = DEFAULT_GROWTH_PROFILE;
const evidence = { total: 2, recent: 2 };
const emailContact = { emails: 1, phonesOnly: 0 };
const strongWhatsApp: ScoreRatings["needSignals"][number] = {
  signal: "orders_or_enquiries_via_whatsapp_or_phone",
  strength: "strong",
  evidenceId: "e1",
  note: "Homepage asks customers to WhatsApp orders.",
};

test("the default profile is valid and its weights add up to one", () => {
  assert.equal(growthProfileSchema.safeParse(profile).success, true);
});

test("a well-fitting, evidenced, reachable prospect qualifies, with an explanation", () => {
  const result = scoreProspect(
    {
      fit: { industry: "yes", size: "yes", region: "yes" },
      needSignals: [
        strongWhatsApp,
        {
          signal: "relies_on_paper_or_spreadsheets",
          strength: "some",
          evidenceId: "e2",
          note: "Order form is a printable PDF.",
        },
      ],
    },
    { contacts: emailContact, evidence },
    profile,
  );
  // need = 1 - (0.4 * 0.7) = 0.72; raw = 0.3 + 0.36 + 0.2 = 0.86; confidence 0.9 → 77
  assert.deepEqual(result.components, { fit: 1, need: 0.72, reach: 1, confidence: 0.9 });
  assert.equal(result.score, 77);
  assert.equal(result.qualified, true);
  assert.ok(
    result.explanation.some((line) => line.includes("orders_or_enquiries_via_whatsapp_or_phone")),
  );
});

test("the same ratings always produce the same score", () => {
  const ratings: ScoreRatings = {
    fit: { industry: "partial", size: "unknown", region: "yes" },
    needSignals: [strongWhatsApp],
  };
  const facts = { contacts: emailContact, evidence };
  assert.deepEqual(scoreProspect(ratings, facts, profile), scoreProspect(ratings, facts, profile));
});

test("signals outside the profile and duplicate signals do not inflate the score", () => {
  const base = scoreProspect(
    { fit: { industry: "yes", size: "yes", region: "yes" }, needSignals: [strongWhatsApp] },
    { contacts: emailContact, evidence },
    profile,
  );
  const padded = scoreProspect(
    {
      fit: { industry: "yes", size: "yes", region: "yes" },
      needSignals: [
        strongWhatsApp,
        { ...strongWhatsApp, evidenceId: "e2" },
        { signal: "invented_signal", strength: "strong", evidenceId: "e1", note: "x" },
      ],
    },
    { contacts: emailContact, evidence },
    profile,
  );
  assert.equal(padded.score, base.score);
});

test("no contact means not qualified, whatever the score", () => {
  const result = scoreProspect(
    {
      fit: { industry: "yes", size: "yes", region: "yes" },
      needSignals: [strongWhatsApp, { ...strongWhatsApp, signal: "no_or_outdated_website" }],
    },
    { contacts: { emails: 0, phonesOnly: 0 }, evidence },
    profile,
  );
  assert.equal(result.components.reach, 0);
  assert.equal(result.qualified, false);
});

test("disqualification scores zero and says why", () => {
  const result = scoreProspect(
    {
      fit: { industry: "yes", size: "yes", region: "yes" },
      needSignals: [strongWhatsApp],
      disqualifiedReason: "competing IT or software company",
    },
    { contacts: emailContact, evidence },
    profile,
  );
  assert.deepEqual([result.score, result.disqualified, result.qualified], [0, true, false]);
});

test("pitch rules: a specific, plain pitch passes", () => {
  assert.deepEqual(
    checkPitch(
      "Taking WhatsApp orders at Acme Hardware",
      "Hello Acme team, I noticed your homepage asks customers to call or WhatsApp to order. We build simple order systems that capture those WhatsApp orders, track stock and show daily sales in one place. Would a 20-minute call next week be useful?",
    ),
    [],
  );
});

test("pitch rules: placeholders, prices, links, opt-out text and pressure are rejected", () => {
  const rules = (subject: string, body: string) =>
    checkPitch(subject, body).map((problem) => problem.rule);
  const long =
    "We help businesses like yours replace manual work with simple systems that save time.";
  assert.deepEqual(rules("Hello [Name]", long), ["placeholder"]);
  assert.deepEqual(rules("Hello {{company}}", long), ["placeholder"]);
  assert.deepEqual(rules("Offer", `${long} Only $10 a month.`), ["price"]);
  assert.deepEqual(rules("Offer", `${long} It costs 50 USD.`), ["price"]);
  assert.deepEqual(rules("Offer", `${long} See https://camluk.co.za`), ["link"]);
  assert.deepEqual(rules("Offer", `${long} Reply STOP to unsubscribe.`), ["opt_out"]);
  assert.deepEqual(rules("Act now!", long), ["pressure"]);
  assert.deepEqual(rules("Hi", "Too short."), ["length", "length"]);
});
