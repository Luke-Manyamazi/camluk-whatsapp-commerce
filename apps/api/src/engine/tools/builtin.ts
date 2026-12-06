import { z } from "zod";
import { createApprovalRequest } from "../governance/approvals.js";
import { recordTaskEvent } from "../governance/audit.js";
import type { Queryable } from "../db.js";
import { createDiscoveryProvider, type DiscoveryProvider } from "../research/discovery.js";
import { SafeFetcher } from "../research/fetcher.js";
import {
  discoverySearch,
  prospectsCreateCandidate,
  prospectsFindDuplicates,
  prospectsList,
  prospectsUpdateProfile,
  webFetch,
} from "./research.js";
import { ToolRegistry, type ToolHandler } from "./types.js";

/** services.list — the business's active offerings (source of truth for matching). */
export const servicesList: ToolHandler<Record<string, never>, unknown> = {
  key: "services.list",
  description: "List the business's active offerings (name, category, description).",
  riskClass: "read",
  input: z.object({}).strict(),
  async run(context) {
    const { rows } = await context.db.query(
      `select id, name, category, description from public.services
       where business_id = $1 and active order by name`,
      [context.businessId],
    );
    return { services: rows };
  },
};

const reportInput = z
  .object({
    title: z.string().trim().min(1).max(200),
    body: z.string().trim().min(1).max(20000),
  })
  .strict();

/** reports.write — stores a written analysis on the task timeline. */
export const reportsWrite: ToolHandler<z.infer<typeof reportInput>, unknown> = {
  key: "reports.write",
  description: "Store a written report or analysis as part of this task's result.",
  riskClass: "internal_write",
  input: reportInput,
  async run(context, input) {
    await recordTaskEvent(context.db, context.businessId, context.taskId, "note", {
      report: input,
    });
    return { stored: true, title: input.title };
  },
};

const proposalInput = z
  .object({
    summary: z.string().trim().min(1).max(2000),
    proposal: z.record(z.string(), z.unknown()),
  })
  .strict();

/**
 * campaign.propose — asks a human to approve a campaign. It never sends anything; the
 * approval is bound to the exact proposal by its hash (ADR-0003).
 */
export const campaignPropose: ToolHandler<z.infer<typeof proposalInput>, unknown> = {
  key: "campaign.propose",
  description:
    "Propose a campaign (audience, offering, limits, schedule) for human approval. Does not send anything.",
  riskClass: "internal_write",
  input: proposalInput,
  async run(context, input) {
    const approval = await createApprovalRequest(context.db, {
      businessId: context.businessId,
      objectiveId: context.objectiveId,
      taskId: context.taskId,
      actionType: "campaign_launch",
      riskClass: "external_write",
      requiredRole: "admin",
      summary: input.summary,
      payload: input.proposal,
      requestedByAgent: context.agentKey,
    });
    return { approvalId: approval.id, status: approval.status };
  },
};

export interface ToolDependencies {
  fetcher: SafeFetcher;
  discovery: DiscoveryProvider;
}

/** Tools with shipped, tested handlers. Must match the enabled rows in tool_definitions. */
export function createBuiltinToolRegistry(deps: ToolDependencies): ToolRegistry {
  return new ToolRegistry()
    .register(servicesList)
    .register(reportsWrite)
    .register(campaignPropose)
    .register(discoverySearch(deps.discovery))
    .register(webFetch(deps.fetcher))
    .register(prospectsCreateCandidate)
    .register(prospectsFindDuplicates)
    .register(prospectsList)
    .register(prospectsUpdateProfile);
}

/** Production wiring: the safe fetcher on the engine pool and discovery from env. */
export function createDefaultToolRegistry(db: Queryable): ToolRegistry {
  return createBuiltinToolRegistry({
    fetcher: new SafeFetcher({ db }),
    discovery: createDiscoveryProvider(),
  });
}
