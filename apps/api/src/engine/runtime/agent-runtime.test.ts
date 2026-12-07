import test from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";
import type { EffectiveAgent } from "../agents/registry.js";
import { EngineError } from "../db.js";
import type { TaskEventType } from "../governance/audit.js";
import { finalText, ScriptedModelProvider, toolCall } from "../models/fake.js";
import { ToolRegistry } from "../tools/types.js";
import { runAgent, type RuntimeDependencies } from "./agent-runtime.js";

function agent(overrides: Partial<EffectiveAgent> = {}): EffectiveAgent {
  return {
    key: "copywriter",
    name: "Copywriter",
    model: "test-model",
    systemPrompt: "You are a test agent.",
    maxSteps: 5,
    maxTokens: 10_000,
    enabled: true,
    templateVersion: 1,
    configVersion: 1,
    tools: [
      {
        key: "notes.add",
        description: "Add a note",
        riskClass: "internal_write",
        enabled: true,
        grant: "allow",
      },
      {
        key: "quote.create",
        description: "Create a quote",
        riskClass: "sensitive",
        enabled: true,
        grant: "allow",
      },
      {
        key: "reports.write",
        description: "Write report",
        riskClass: "internal_write",
        enabled: false,
        grant: "allow",
      },
    ],
    ...overrides,
  };
}

function harness(provider: ScriptedModelProvider) {
  const ran: Array<{ key: string; input: unknown }> = [];
  const events: Array<{ type: TaskEventType; payload: Record<string, unknown> }> = [];
  const approvals: Array<{ tool: string; input: unknown }> = [];
  const registry = new ToolRegistry();
  for (const [key, riskClass] of [
    ["notes.add", "internal_write"],
    ["quote.create", "sensitive"],
    ["reports.write", "internal_write"],
    ["outreach.send", "external_write"],
  ] as const) {
    registry.register({
      key,
      description: key,
      riskClass,
      input: z.object({ text: z.string().min(1) }).strict(),
      async run(_context, input) {
        ran.push({ key, input });
        return { ok: true };
      },
    });
  }
  const deps: RuntimeDependencies = {
    provider,
    registry,
    context: {
      db: { query: async () => ({}) } as never,
      businessId: "b",
      objectiveId: "o",
      taskId: "t",
      agentKey: "copywriter",
    },
    recordEvent: async (type, payload) => {
      events.push({ type, payload });
    },
    requestApproval: async (tool, input) => {
      approvals.push({ tool, input });
      return "approval-1";
    },
  };
  return { deps, ran, events, approvals };
}

test("a granted tool runs and its result is returned to the model", async () => {
  const provider = new ScriptedModelProvider([
    toolCall("notes__add", { text: "hi" }),
    finalText("done"),
  ]);
  const { deps, ran } = harness(provider);
  const result = await runAgent(agent(), "brief", deps);
  assert.equal(result.text, "done");
  assert.deepEqual(ran, [{ key: "notes.add", input: { text: "hi" } }]);
  const lastRequest = provider.requests.at(-1)!;
  const toolResult = lastRequest.messages.at(-1)!.content[0];
  assert.equal(toolResult.type, "tool_result");
});

test("only enabled, granted tools are offered to the model", async () => {
  const provider = new ScriptedModelProvider([finalText("ok")]);
  const { deps } = harness(provider);
  await runAgent(agent(), "brief", deps);
  assert.deepEqual(provider.requests[0].tools.map((tool) => tool.name).sort(), [
    "notes__add",
    "quote__create",
  ]);
});

test("prompt injection: a tool the agent was never granted is denied and never runs", async () => {
  // Simulates a model that "obeys" instructions hidden in a fetched web page.
  const provider = new ScriptedModelProvider([
    toolCall("outreach__send", { text: "spam everyone" }),
    finalText("tried"),
  ]);
  const { deps, ran, events } = harness(provider);
  await runAgent(agent(), "brief", deps);
  assert.deepEqual(ran, []);
  const decision = events.find((event) => event.type === "policy_decision");
  assert.equal(decision?.payload.decision, "deny");
  assert.equal(decision?.payload.reason, "not_granted");
});

test("a disabled tool is denied even if the model calls it", async () => {
  const provider = new ScriptedModelProvider([
    toolCall("reports__write", { text: "x" }),
    finalText("ok"),
  ]);
  const { deps, ran } = harness(provider);
  await runAgent(agent(), "brief", deps);
  assert.deepEqual(ran, []);
});

test("sensitive tools raise an owner approval instead of running", async () => {
  const provider = new ScriptedModelProvider([
    toolCall("quote__create", { text: "10% off" }),
    finalText("asked"),
  ]);
  const { deps, ran, approvals } = harness(provider);
  await runAgent(agent(), "brief", deps);
  assert.deepEqual(ran, []);
  assert.deepEqual(approvals, [{ tool: "quote.create", input: { text: "10% off" } }]);
});

test("a business-level require_approval grant gates an otherwise internal tool", async () => {
  const provider = new ScriptedModelProvider([
    toolCall("notes__add", { text: "x" }),
    finalText("ok"),
  ]);
  const { deps, ran, approvals } = harness(provider);
  const gated = agent();
  gated.tools[0] = { ...gated.tools[0], grant: "require_approval" };
  await runAgent(gated, "brief", deps);
  assert.deepEqual(ran, []);
  assert.equal(approvals.length, 1);
});

test("invalid tool input is rejected before the handler runs", async () => {
  const provider = new ScriptedModelProvider([
    toolCall("notes__add", { text: "" }),
    finalText("ok"),
  ]);
  const { deps, ran } = harness(provider);
  await runAgent(agent(), "brief", deps);
  assert.deepEqual(ran, []);
});

test("on its last step, an agent must report instead of calling more tools", async () => {
  const provider = new ScriptedModelProvider([
    toolCall("notes__add", { text: "one" }),
    toolCall("notes__add", { text: "two" }),
    // Even if a model ignored tool_choice "none", the runtime does not run the call.
    {
      content: [
        { type: "text", text: "Saved two notes; a third is still missing." },
        { type: "tool_use", id: "late", name: "notes__add", input: { text: "three" } },
      ],
      stopReason: "tool_use",
      usage: { inputTokens: 100, outputTokens: 50 },
    },
  ]);
  const { deps, ran } = harness(provider);
  const result = await runAgent(agent({ maxSteps: 3 }), "brief", deps);
  assert.equal(result.text, "Saved two notes; a third is still missing.");
  assert.equal(ran.length, 2);
  assert.equal(provider.requests[0].toolChoice, undefined);
  assert.equal(provider.requests[2].toolChoice, "none");
  const last = provider.requests[2].messages.at(-1)!;
  assert.ok(
    last.content.some(
      (block) => block.type === "text" && /Do not call any more tools/.test(block.text),
    ),
  );
});

test("near the token budget, an agent reports what it has instead of failing", async () => {
  const provider = new ScriptedModelProvider([
    toolCall("notes__add", { text: "one" }),
    finalText("Saved one note before the budget ran out."),
  ]);
  const { deps, ran } = harness(provider);
  // 150 tokens used; another call plus a report would not fit in 2,500.
  const result = await runAgent(agent({ maxTokens: 2_500 }), "brief", deps);
  assert.equal(result.text, "Saved one note before the budget ran out.");
  assert.equal(ran.length, 1);
  assert.equal(provider.requests[1].toolChoice, "none");
});

test("token usage beyond the budget stops the run", async () => {
  const provider = new ScriptedModelProvider([toolCall("notes__add", { text: "x" })]);
  const { deps } = harness(provider);
  await assert.rejects(
    runAgent(agent({ maxTokens: 200 }), "brief", deps),
    (error: unknown) => error instanceof EngineError && error.code === "budget_exceeded",
  );
});
