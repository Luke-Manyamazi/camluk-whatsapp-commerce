import type { z } from "zod";
import type { Queryable } from "../db.js";
import type { PolicyInput, RiskClass } from "../governance/policy.js";

/**
 * Built by the runtime, never by the model. Tools derive tenant context only from here.
 */
export interface ExecutionContext {
  readonly db: Queryable;
  readonly businessId: string;
  readonly objectiveId: string;
  readonly taskId: string;
  readonly agentKey: string;
}

export interface ToolHandler<Input = unknown, Output = unknown> {
  readonly key: string;
  readonly description: string;
  readonly riskClass: RiskClass;
  readonly input: z.ZodType<Input>;
  run(context: ExecutionContext, input: Input): Promise<Output>;
  /**
   * For tools that act outside the business (fetching, sending): gathers the facts the
   * central policy needs (robots.txt, blocklists, campaign approval, suppression).
   */
  preflight?(
    context: ExecutionContext,
    input: Input,
  ): Promise<Pick<PolicyInput, "fetch" | "outbound">>;
}

export class ToolRegistry {
  private readonly handlers = new Map<string, ToolHandler>();

  register<Input, Output>(handler: ToolHandler<Input, Output>): this {
    if (this.handlers.has(handler.key)) throw new Error(`Tool ${handler.key} registered twice`);
    this.handlers.set(handler.key, handler as unknown as ToolHandler);
    return this;
  }

  get(key: string): ToolHandler | undefined {
    return this.handlers.get(key);
  }

  keys(): string[] {
    return [...this.handlers.keys()].sort();
  }
}
