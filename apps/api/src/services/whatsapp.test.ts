import test from "node:test";
import assert from "node:assert/strict";
import { describeGraphError, parseWhatsAppWebhook } from "./whatsapp.js";

test("parses inbound WhatsApp text messages with phone number and contact name", () => {
  const result = parseWhatsAppWebhook({
    entry: [
      {
        changes: [
          {
            value: {
              metadata: { phone_number_id: "phone-123" },
              contacts: [{ wa_id: "263771234567", profile: { name: "Test Customer" } }],
              messages: [
                {
                  id: "wamid.inbound-1",
                  from: "263771234567",
                  timestamp: "1779000000",
                  type: "text",
                  text: { body: "I need a website" },
                },
              ],
            },
          },
        ],
      },
    ],
  });

  assert.deepEqual(result.messages, [
    {
      messageId: "wamid.inbound-1",
      from: "263771234567",
      name: "Test Customer",
      text: "I need a website",
      phoneNumberId: "phone-123",
      timestamp: "1779000000",
    },
  ]);
  assert.equal(result.statuses.length, 0);
});

test("parses WhatsApp delivery status updates", () => {
  const result = parseWhatsAppWebhook({
    entry: [
      {
        changes: [
          {
            value: {
              metadata: { phone_number_id: "phone-123" },
              statuses: [
                {
                  id: "wamid.outbound-1",
                  status: "delivered",
                  timestamp: "1779000001",
                },
              ],
            },
          },
        ],
      },
    ],
  });

  assert.deepEqual(result.statuses, [
    {
      messageId: "wamid.outbound-1",
      status: "delivered",
      timestamp: "1779000001",
      error: undefined,
      phoneNumberId: "phone-123",
    },
  ]);
  assert.equal(result.messages.length, 0);
});

test("ignores unsupported message types and malformed webhook collections", () => {
  const result = parseWhatsAppWebhook({
    entry: [
      {
        changes: [
          {
            value: {
              messages: [
                { id: "image-1", from: "263771234567", type: "image" },
                { id: "missing-text", from: "263771234567", type: "text" },
              ],
              statuses: [{ id: "unknown-status", status: "typing" }],
            },
          },
        ],
      },
    ],
  });

  assert.deepEqual(result, { messages: [], statuses: [] });
  assert.deepEqual(parseWhatsAppWebhook({}), { messages: [], statuses: [] });
});

test("channels without stored credentials decrypt to empty (not configured)", async () => {
  const { decryptOptionalWhatsAppSecret } = await import("./whatsapp-channels.js");
  assert.equal(decryptOptionalWhatsAppSecret(null), "");
  assert.equal(decryptOptionalWhatsAppSecret(undefined), "");
  assert.equal(decryptOptionalWhatsAppSecret(""), "");
});

test("rule replies are sent for every action type that has reply text", async () => {
  const { ruleReplyToSend } = await import("./whatsapp.js");
  const ok = { success: true };
  assert.equal(
    ruleReplyToSend({ actionType: "create_lead", responseText: " Thanks! " }, ok),
    "Thanks!",
  );
  assert.equal(
    ruleReplyToSend({ actionType: "human_handoff", responseText: "A person will reply." }, ok),
    "A person will reply.",
  );
  assert.equal(
    ruleReplyToSend({ actionType: "create_lead", responseText: "Thanks" }, { success: false }),
    "Thanks",
  );
  assert.equal(ruleReplyToSend({ actionType: "send_reply", responseText: "Hi" }, ok), "Hi");
  assert.equal(
    ruleReplyToSend({ actionType: "send_reply", responseText: "Hi" }, { success: false }),
    null,
  );
  assert.equal(ruleReplyToSend({ actionType: "add_tag", responseText: "  " }, ok), null);
  assert.equal(ruleReplyToSend({ actionType: "create_lead", responseText: null }, ok), null);
});

test("failed sends carry Meta's reason, not just the status code", () => {
  assert.equal(
    describeGraphError(400, {
      error: { message: "(#131030) Recipient phone number not in allowed list", code: 131030 },
    }),
    "WhatsApp API request failed (400): (#131030) Recipient phone number not in allowed list [code 131030]",
  );
  assert.equal(describeGraphError(500, null), "WhatsApp API request failed (500)");
  assert.equal(describeGraphError(401, { error: {} }), "WhatsApp API request failed (401)");
});
