import { businessSearchFromObjective } from "../research/search-query.js";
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
      return toolCall("discovery__search", businessSearchFromObjective(objective), id);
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
            source: next.source ?? "google_places",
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

    // Qualification, matching and pitching work through prospects.list.
    type Listed = {
      id: string;
      name: string;
      status: string;
      summary: string | null;
      need_signals: unknown;
      evidence: Array<{ id: string }>;
      contacts: Array<{ id: string; email: string | null }>;
      offer_match: { serviceId: string; service: string } | null;
    };
    const growthTools = ["prospects__score", "prospects__match_offer", "pitches__draft"];
    if (
      growthTools.some((tool) => available.has(tool)) &&
      available.has("prospects__list") &&
      !used.has("prospects__list")
    ) {
      return toolCall("prospects__list", {}, id);
    }
    const listed = (resultOf("prospects__list")?.prospects ?? null) as Listed[] | null;
    const mentionsWhatsApp = (prospect: Listed) =>
      /whatsapp|call|phone/i.test(
        `${prospect.summary ?? ""} ${JSON.stringify(prospect.need_signals ?? [])}`,
      );

    if (available.has("prospects__score") && listed) {
      const targets = listed.filter(
        (prospect) =>
          prospect.evidence.length > 0 && ["candidate", "researched"].includes(prospect.status),
      );
      const target = targets[count("prospects__score")];
      if (target) {
        return toolCall(
          "prospects__score",
          {
            prospectId: target.id,
            fit: { industry: "yes", size: "partial", region: "yes" },
            needSignals: mentionsWhatsApp(target)
              ? [
                  {
                    signal: "orders_or_enquiries_via_whatsapp_or_phone",
                    strength: "strong",
                    evidenceId: target.evidence[0].id,
                    note: "The website asks customers to call or WhatsApp to order.",
                  },
                ]
              : [],
          },
          id,
        );
      }
    }

    if (available.has("prospects__match_offer") && listed) {
      if (available.has("services__list") && !used.has("services__list")) {
        return toolCall("services__list", {}, id);
      }
      const services = (resultOf("services__list")?.services ?? []) as Array<{
        id: string;
        category: string;
      }>;
      const qualified = listed.filter(
        (prospect) => prospect.status === "qualified" && prospect.evidence.length,
      );
      const target = qualified[count("prospects__match_offer")];
      if (target && services.length) {
        const preferred = mentionsWhatsApp(target) ? "whatsapp-commerce" : "business-software";
        const service = services.find((item) => item.category === preferred) ?? services[0];
        return toolCall(
          "prospects__match_offer",
          {
            prospectId: target.id,
            serviceId: service.id,
            fitScore: 75,
            rationale: `${target.name} takes orders by phone or WhatsApp according to its website (demo model).`,
            evidenceIds: [target.evidence[0].id],
          },
          id,
        );
      }
    }

    if (available.has("pitches__draft") && listed) {
      const ready = listed.filter(
        (prospect) =>
          prospect.status === "qualified" &&
          prospect.offer_match &&
          prospect.evidence.length &&
          prospect.contacts.some((contact) => contact.email),
      );
      const target = ready[count("pitches__draft")];
      if (target) {
        const contact = target.contacts.find((item) => item.email)!;
        return toolCall(
          "pitches__draft",
          {
            prospectId: target.id,
            serviceId: target.offer_match!.serviceId,
            contactId: contact.id,
            subject: `Orders on WhatsApp at ${target.name}`.slice(0, 150),
            body: [
              `Hello ${target.name} team,`,
              "",
              "I noticed on your website that customers call or WhatsApp you to place orders.",
              `Camluk helps businesses like yours with ${target.offer_match!.service}, so orders are captured in one place and nothing gets lost in the chat.`,
              "",
              "Would a short call next week be useful?",
              "",
              "Kind regards,",
              "Camluk Technologies",
            ].join("\n"),
            evidenceIds: [target.evidence[0].id],
          },
          id,
        );
      }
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
          name: "Growth campaign (demo model)",
          summary: `Outreach to qualified prospects for: ${summary.split("\n")[0].slice(0, 200)}`,
          dailySendLimit: 20,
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
