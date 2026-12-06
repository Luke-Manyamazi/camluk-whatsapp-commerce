import type {
  ContentBlock,
  ModelProvider,
  ModelRequest,
  ModelResponse,
  ToolUseBlock,
} from "./types.js";

const usage = { inputTokens: 100, outputTokens: 50 };

/** Replays a fixed list of responses (or functions of the request), for unit tests. */
export class ScriptedModelProvider implements ModelProvider {
  readonly name = "scripted";
  readonly requests: ModelRequest[] = [];
  private turn = 0;

  constructor(
    private readonly script: Array<ModelResponse | ((request: ModelRequest) => ModelResponse)>,
  ) {}

  async generate(request: ModelRequest): Promise<ModelResponse> {
    this.requests.push(structuredClone(request));
    const step = this.script[Math.min(this.turn, this.script.length - 1)];
    this.turn += 1;
    return typeof step === "function" ? step(request) : step;
  }
}

export function toolCall(name: string, input: unknown, id = `call_${name}`): ModelResponse {
  return {
    content: [{ type: "tool_use", id, name, input }],
    stopReason: "tool_use",
    usage,
  };
}

export function finalText(text: string): ModelResponse {
  return { content: [{ type: "text", text }], stopReason: "end_turn", usage };
}

/**
 * Deterministic stand-in for a real model, used in CI and for local demos (no API key,
 * no cost). It uses each available tool once, in a fixed order, and then summarises.
 * It exercises the full runtime path: tool calls, policy, results and approvals.
 */
export class DemoModelProvider implements ModelProvider {
  readonly name = "demo";
  private static readonly order = ["services__list", "reports__write", "campaign__propose"];

  async generate(request: ModelRequest): Promise<ModelResponse> {
    const blocks = request.messages.flatMap((message) => message.content);
    const uses = blocks.filter((block): block is ToolUseBlock => block.type === "tool_use");
    const used = new Set(uses.map((block) => block.name));
    const count = (name: string) => uses.filter((block) => block.name === name).length;
    const resultOf = (name: string): Record<string, any> | null => {
      const use = [...uses].reverse().find((block) => block.name === name);
      const found = blocks.find(
        (block) => block.type === "tool_result" && use && block.toolUseId === use.id,
      );
      if (!found || found.type !== "tool_result" || found.isError) return null;
      try {
        return JSON.parse(found.content) as Record<string, any>;
      } catch {
        return null;
      }
    };
    const available = new Set(request.tools.map((tool) => tool.name));
    const brief = firstUserText(request.messages[0]?.content ?? []);
    const id = `demo_${uses.length}`;

    // Discovery: search once, then save each candidate found (up to five).
    if (available.has("discovery__search") && !used.has("discovery__search")) {
      const objective = brief
        .split("\n")[0]
        .replace(/^Objective:\s*/, "")
        .slice(0, 200);
      return toolCall("discovery__search", { query: objective || "businesses in Harare" }, id);
    }
    if (available.has("prospects__create_candidate")) {
      const candidates = (resultOf("discovery__search")?.candidates ?? []) as Array<
        Record<string, any>
      >;
      const next = candidates.slice(0, 5)[count("prospects__create_candidate")];
      if (next) {
        return toolCall(
          "prospects__create_candidate",
          {
            name: next.name,
            ...(next.websiteUrl ? { websiteUrl: next.websiteUrl } : {}),
            ...(next.address ? { address: next.address } : {}),
            ...(next.phone ? { phone: next.phone } : {}),
            ...(next.category ? { category: next.category } : {}),
            source: "google_places",
            sourceRef: next.sourceRef,
          },
          id,
        );
      }
    }

    // Per-prospect research: fetch the site from the brief, then record what it shows.
    const prospectId = brief.match(/Prospect ID: ([0-9a-f-]{36})/)?.[1];
    const website = brief.match(/Website: (https?:\/\/\S+)/)?.[1];
    if (available.has("web__fetch") && !used.has("web__fetch") && prospectId && website) {
      return toolCall("web__fetch", { prospectId, url: website }, id);
    }
    const fetched = resultOf("web__fetch");
    if (
      available.has("prospects__update_profile") &&
      !used.has("prospects__update_profile") &&
      prospectId &&
      fetched?.fetched
    ) {
      const page = fetched.page?.content ?? {};
      const emails = ((page.emails ?? []) as string[]).slice(0, 2);
      return toolCall(
        "prospects__update_profile",
        {
          prospectId,
          summary:
            [page.title, page.description].filter(Boolean).join(" — ") || "Website reviewed.",
          needSignals: [],
          contacts: emails.map((email) => ({ email, evidenceId: fetched.evidenceId })),
        },
        id,
      );
    }

    const next = DemoModelProvider.order.find((name) => available.has(name) && !used.has(name));
    const summary = brief.slice(0, 500);
    if (next === "services__list") return toolCall(next, {}, id);
    if (next === "reports__write") {
      return toolCall(
        next,
        {
          title: "Findings (demo model)",
          body: `Demo analysis for: ${summary}\n\nResults seen so far:\n${lastToolResults(request)}`,
        },
        id,
      );
    }
    if (next === "campaign__propose") {
      return toolCall(
        next,
        {
          summary: "Proposed campaign (demo model): review the audience and offering below.",
          proposal: {
            objective: summary,
            audience: [],
            dailySendLimit: 20,
            note: "Generated by the demo model. Scored audiences and pitches arrive in Milestone 4.",
          },
        },
        id,
      );
    }
    return finalText(`Completed (demo model). ${uses.length} tool call(s) made.`);
  }
}

function firstUserText(content: ContentBlock[]): string {
  const block = content.find((item) => item.type === "text");
  return block && block.type === "text" ? block.text : "";
}

function lastToolResults(request: ModelRequest): string {
  return request.messages
    .flatMap((message) => message.content)
    .filter((block) => block.type === "tool_result")
    .map((block) => (block.type === "tool_result" ? block.content.slice(0, 800) : ""))
    .join("\n");
}
