import { test } from "node:test";
import assert from "node:assert/strict";
import { classifyByRules, classifyReply } from "./classify.js";
import { composeOutreachText, messageContentHash } from "./content.js";
import { outreachSettingsSchema, DEFAULT_OUTREACH_SETTINGS } from "./settings.js";

test("opt-outs and auto-replies are decided by rules, never by a model", async () => {
  assert.equal(
    classifyByRules({ subject: "Re: hi", text: "Please unsubscribe me." }),
    "unsubscribe",
  );
  assert.equal(classifyByRules({ subject: "Re: hi", text: "Stop emailing us" }), "unsubscribe");
  assert.equal(classifyByRules({ subject: "Automatic reply: hi", text: "Thanks" }), "auto_reply");
  assert.equal(
    classifyByRules({ subject: "Re: hi", text: "I am currently out of the office." }),
    "auto_reply",
  );
  // Quoted text from our own email must not count ("…use this link to unsubscribe").
  assert.equal(
    classifyByRules({
      subject: "Re: hi",
      text: "Sounds good!\n\nOn Tue, Camluk wrote:\n> To unsubscribe…",
    }),
    null,
  );
  const throwing = {
    classify: async () => {
      throw new Error("down");
    },
  };
  assert.deepEqual(await classifyReply({ subject: "", text: "Tell me more" }, throwing), {
    classification: "needs_review",
    by: "rules",
  });
  assert.deepEqual(await classifyReply({ subject: "", text: "Tell me more" }, null), {
    classification: "needs_review",
    by: "rules",
  });
});

test("every email keeps the approved body first and ends with identity and opt-out", () => {
  const text = composeOutreachText({
    body: "Hello team,\n\nShort pitch.",
    senderName: "Camluk Technologies",
    postalAddress: "12 Example Road, Harare",
    unsubscribeUrl: "https://api.example.com/api/outreach/unsubscribe?t=abc",
  });
  assert.ok(
    text.startsWith(
      "Hello team,\n\nShort pitch.\n\n—\nCamluk Technologies · 12 Example Road, Harare",
    ),
  );
  assert.match(text, /reply "unsubscribe" or use this link: https:\/\/api.example.com/);
});

test("content hashes ignore address case but not wording", () => {
  const base = { to: "Info@Acme.co.zw", subject: "Hi", body: "x".repeat(60) };
  assert.equal(messageContentHash(base), messageContentHash({ ...base, to: "info@acme.co.zw" }));
  assert.notEqual(messageContentHash(base), messageContentHash({ ...base, body: "y".repeat(60) }));
});

test("settings: sending needs an identity, test mode needs a recipient", () => {
  assert.ok(outreachSettingsSchema.safeParse(DEFAULT_OUTREACH_SETTINGS).success);
  const on = { ...DEFAULT_OUTREACH_SETTINGS, enabled: true };
  assert.ok(!outreachSettingsSchema.safeParse(on).success);
  assert.ok(
    outreachSettingsSchema.safeParse({
      ...on,
      testRecipient: "me@camluk.test",
      senderName: "Camluk",
      postalAddress: "Harare",
    }).success,
  );
  assert.ok(
    !outreachSettingsSchema.safeParse({
      ...DEFAULT_OUTREACH_SETTINGS,
      windowStartHour: 17,
      windowEndHour: 8,
    }).success,
  );
});
