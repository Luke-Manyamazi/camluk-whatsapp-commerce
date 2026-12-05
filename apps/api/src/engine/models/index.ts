import { AnthropicModelProvider } from "./anthropic.js";
import { DemoModelProvider } from "./fake.js";
import type { ModelProvider } from "./types.js";

/**
 * Chooses the model provider from ENGINE_MODEL_PROVIDER: "demo" (default; deterministic,
 * no API key, no cost) or "anthropic" (requires ANTHROPIC_API_KEY on the worker).
 */
export function createModelProvider(
  name = process.env.ENGINE_MODEL_PROVIDER ?? "demo",
): ModelProvider {
  if (name === "anthropic") return new AnthropicModelProvider();
  if (name === "demo") return new DemoModelProvider();
  throw new Error(`Unknown ENGINE_MODEL_PROVIDER "${name}" (expected "demo" or "anthropic")`);
}

export * from "./types.js";
