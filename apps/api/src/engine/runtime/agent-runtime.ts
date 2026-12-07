import { z } from "zod";
import type { EffectiveAgent, EffectiveTool } from "../agents/registry.js";
import { EngineError } from "../db.js";
import { evaluatePolicy, type PolicyDecision } from "../governance/policy.js";
import type { TaskEventType } from "../governance/audit.js";
import {
  fromModelToolName,
  toModelToolName,
  type ModelMessage,
  type ModelProvider,
  type ToolResultBlock,
  type ToolSpec,
  type ToolUseBlock,
} from "../models/types.js";
import type { ExecutionContext, ToolRegistry } from "../tools/types.js";

export interface RuntimeDependencies {
  provider: ModelProvider;
  registry: ToolRegistry;
  context: ExecutionContext;
  recordEvent(type: TaskEventType, payload: Record<string, unknown>): Promise<void>;
  /** Raises an approval request for a gated tool call; returns its id. */
  requestApproval(toolKey: string, input: unknown, decision: PolicyDecision): Promise<string>;
}

export interface AgentRunResult {
  text: string;
  toolCalls: number;
  tokens: number;
  steps: number;
}

const MAX_RESULT_CHARS = 20000;

/** Tools the model may see: granted, enabled, not denied, and with a shipped handler. */
export function exposedTools(agent: EffectiveAgent, registry: ToolRegistry): EffectiveTool[] {
  return agent.tools.filter(
    (tool) => tool.enabled && tool.grant !== "deny" && registry.get(tool.key) !== undefined,
  );
}

function toolSpec(tool: EffectiveTool, registry: ToolRegistry): ToolSpec {
  const handler = registry.get(tool.key)!;
  const schema = z.toJSONSchema(handler.input) as Record<string, unknown>;
  delete schema.$schema;
  return { name: toModelToolName(tool.key), description: tool.description, inputSchema: schema };
}

/**
 * Runs one agent on one task. Safety does not depend on the model: every tool call is
 * checked against the agent's grants and the central policy, inputs are validated, and
 * step and token budgets are enforced.
 */
export async function runAgent(
  agent: EffectiveAgent,
  brief: string,
  deps: RuntimeDependencies,
): Promise<AgentRunResult> {
  const visible = exposedTools(agent, deps.registry);
  const tools = visible.map((tool) => toolSpec(tool, deps.registry));
  const messages: ModelMessage[] = [{ role: "user", content: [{ type: "text", text: brief }] }];
  let tokens = 0;
  let toolCalls = 0;

  // When the next call would likely exceed the token budget, or this is the last step, the
  // agent gets one final call without tools and must report what it has done. Work already
  // saved (prospects, evidence, drafts) is then summarised instead of lost to a failure.
  let wrapUp = false;
  for (let step = 1; step <= agent.maxSteps; step += 1) {
    const response = await deps.provider.generate({
      model: agent.model,
      system: agent.systemPrompt,
      messages,
      tools,
      maxTokens: Math.min(4096, agent.maxTokens),
      ...(wrapUp ? { toolChoice: "none" as const } : {}),
    });
    const callTokens = response.usage.inputTokens + response.usage.outputTokens;
    tokens += callTokens;
    await deps.recordEvent("model_call", {
      step,
      provider: deps.provider.name,
      model: agent.model,
      stopReason: response.stopReason,
      usage: response.usage,
      ...(wrapUp ? { wrapUp: true } : {}),
    });
    if (tokens > agent.maxTokens) {
      throw new EngineError(
        `Token budget exceeded (${tokens} > ${agent.maxTokens}).`,
        "budget_exceeded",
      );
    }

    messages.push({ role: "assistant", content: response.content });
    const calls = wrapUp
      ? []
      : response.content.filter((block): block is ToolUseBlock => block.type === "tool_use");
    if (calls.length === 0) {
      const text = response.content
        .map((block) => (block.type === "text" ? block.text : ""))
        .join("\n")
        .trim();
      return { text, toolCalls, tokens, steps: step };
    }

    const results: ToolResultBlock[] = [];
    for (const call of calls) {
      toolCalls += 1;
      results.push(await executeToolCall(agent, call, deps));
    }
    const content: ModelMessage["content"] = [...results];
    // The next call re-reads everything so far, plus these results (about 4 characters a token).
    const resultChars = results.reduce((sum, block) => sum + block.content.length, 0);
    // Room is needed for that call and for a final report after it.
    const nextCallEstimate = callTokens + Math.ceil(resultChars / 4) + 1000;
    if (step + 1 >= agent.maxSteps || tokens + nextCallEstimate * 2.2 > agent.maxTokens) {
      wrapUp = true;
      content.push({
        type: "text",
        text: "You are about to run out of budget for this task. Do not call any more tools. Report now what you did, what you found and saved, and what is still missing.",
      });
    }
    messages.push({ role: "user", content });
  }

  throw new EngineError(`Step budget exceeded (${agent.maxSteps} steps).`, "budget_exceeded");
}

async function executeToolCall(
  agent: EffectiveAgent,
  call: ToolUseBlock,
  deps: RuntimeDependencies,
): Promise<ToolResultBlock> {
  const toolKey = fromModelToolName(call.name);
  const granted = agent.tools.find((tool) => tool.key === toolKey);
  const handler = deps.registry.get(toolKey);
  await deps.recordEvent("tool_call", { tool: toolKey, input: call.input });

  const base = {
    toolKey,
    riskClass: granted?.riskClass ?? handler?.riskClass ?? ("sensitive" as const),
    // Enabled means the handler exists and (for granted tools) the catalogue enables it;
    // whether this agent may use it is the separate grant check, so audit reasons are exact.
    toolEnabled: Boolean(handler) && (granted ? granted.enabled : true),
    grant: granted ? granted.grant : null,
  };

  const result = (content: unknown, isError = false): ToolResultBlock => {
    const text = typeof content === "string" ? content : JSON.stringify(content);
    return {
      type: "tool_result",
      toolUseId: call.id,
      content:
        text.length > MAX_RESULT_CHARS
          ? `${text.slice(0, MAX_RESULT_CHARS)}… [cut off: ${text.length - MAX_RESULT_CHARS} more characters not shown]`
          : text,
      isError,
    };
  };

  // Grant and enablement are decided before the input is even looked at.
  const gate = evaluatePolicy(base);
  if (gate.decision === "deny" && !gate.reason.startsWith("missing_")) {
    await deps.recordEvent("policy_decision", { tool: toolKey, ...gate });
    return result(`Not permitted (${gate.reason}).`, true);
  }

  const parsed = handler!.input.safeParse(call.input ?? {});
  if (!parsed.success) {
    await deps.recordEvent("error", { tool: toolKey, issues: parsed.error.issues.slice(0, 5) });
    return result(
      `Invalid input: ${parsed.error.issues.map((issue) => issue.message).join("; ")}`,
      true,
    );
  }

  // Tools that reach outside (fetching, sending) supply the facts the policy needs.
  const facts = handler!.preflight ? await handler!.preflight(deps.context, parsed.data) : {};
  const decision = evaluatePolicy({ ...base, ...facts });
  await deps.recordEvent("policy_decision", { tool: toolKey, ...decision });
  if (decision.decision === "deny") {
    return result(`Not permitted (${decision.reason}).`, true);
  }

  if (decision.decision === "require_approval") {
    const approvalId = await deps.requestApproval(toolKey, parsed.data, decision);
    await deps.recordEvent("approval", {
      tool: toolKey,
      approvalId,
      requiredRole: decision.requiredRole,
    });
    return result({
      status: "approval_requested",
      approvalId,
      note: "Not executed. A person must approve this first.",
    });
  }

  try {
    const output = await handler!.run(deps.context, parsed.data);
    await deps.recordEvent("tool_result", { tool: toolKey, output });
    return result(output);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Tool failed.";
    await deps.recordEvent("error", { tool: toolKey, message });
    return result(`Tool failed: ${message}`, true);
  }
}
