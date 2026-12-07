import Anthropic from "@anthropic-ai/sdk";
import type {
  ModelProvider,
  ModelRequest,
  ModelResponse,
  TextBlock,
  ToolUseBlock,
} from "./types.js";

/**
 * Anthropic adapter. Runs only in the worker; the API key never reaches the browser,
 * prompts or logs. Retries for transient errors are handled by the SDK.
 */
export class AnthropicModelProvider implements ModelProvider {
  readonly name = "anthropic";
  private readonly client: Anthropic;

  constructor(options: { apiKey?: string; client?: Anthropic } = {}) {
    if (options.client) {
      this.client = options.client;
      return;
    }
    const apiKey = options.apiKey ?? process.env.ANTHROPIC_API_KEY;
    if (!apiKey) throw new Error("ANTHROPIC_API_KEY is not configured");
    this.client = new Anthropic({ apiKey, maxRetries: 3 });
  }

  async generate(request: ModelRequest): Promise<ModelResponse> {
    const response = await this.client.messages.create({
      model: request.model,
      max_tokens: request.maxTokens,
      system: request.system,
      ...(request.toolChoice === "none" ? { tool_choice: { type: "none" as const } } : {}),
      tools: request.tools.map((tool) => ({
        name: tool.name,
        description: tool.description,
        input_schema: tool.inputSchema as Anthropic.Tool.InputSchema,
      })),
      messages: request.messages.map((message) => ({
        role: message.role,
        content: message.content.map((block): Anthropic.ContentBlockParam => {
          if (block.type === "text") return { type: "text", text: block.text };
          if (block.type === "tool_use") {
            return { type: "tool_use", id: block.id, name: block.name, input: block.input };
          }
          return {
            type: "tool_result",
            tool_use_id: block.toolUseId,
            content: block.content,
            is_error: block.isError ?? false,
          };
        }),
      })),
    });

    return {
      content: response.content.flatMap((block): Array<TextBlock | ToolUseBlock> => {
        if (block.type === "text") return [{ type: "text" as const, text: block.text }];
        if (block.type === "tool_use") {
          return [
            { type: "tool_use" as const, id: block.id, name: block.name, input: block.input },
          ];
        }
        return [];
      }),
      stopReason:
        response.stop_reason === "end_turn" ||
        response.stop_reason === "tool_use" ||
        response.stop_reason === "max_tokens"
          ? response.stop_reason
          : "other",
      usage: {
        inputTokens: response.usage.input_tokens,
        outputTokens: response.usage.output_tokens,
      },
    };
  }
}
