/** Provider-neutral model interface (docs/ai-engine/03 §3.3, module 3). */

export type TextBlock = { type: "text"; text: string };
export type ToolUseBlock = { type: "tool_use"; id: string; name: string; input: unknown };
export type ToolResultBlock = {
  type: "tool_result";
  toolUseId: string;
  content: string;
  isError?: boolean;
};

export type ContentBlock = TextBlock | ToolUseBlock | ToolResultBlock;

export interface ModelMessage {
  role: "user" | "assistant";
  content: ContentBlock[];
}

export interface ToolSpec {
  /** Provider-safe name (see toModelToolName). */
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export interface ModelRequest {
  model: string;
  system: string;
  messages: ModelMessage[];
  tools: ToolSpec[];
  maxTokens: number;
  /** "none": the tools stay defined (the history uses them) but the model may not call one. */
  toolChoice?: "auto" | "none";
}

export interface ModelResponse {
  content: Array<TextBlock | ToolUseBlock>;
  stopReason: "end_turn" | "tool_use" | "max_tokens" | "other";
  usage: { inputTokens: number; outputTokens: number };
}

export interface ModelProvider {
  readonly name: string;
  generate(request: ModelRequest): Promise<ModelResponse>;
}

/** Tool keys use dots (services.list); model APIs only allow [a-zA-Z0-9_-]. */
export function toModelToolName(toolKey: string): string {
  return toolKey.replace(/\./g, "__");
}

export function fromModelToolName(name: string): string {
  return name.replace(/__/g, ".");
}
