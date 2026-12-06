import { z } from "zod";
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
import { campaignPropose, pitchesDraft, prospectsMatchOffer, prospectsScore } from "./growth.js";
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
    .register(prospectsUpdateProfile)
    .register(prospectsScore)
    .register(prospectsMatchOffer)
    .register(pitchesDraft);
}

/** Production wiring: the safe fetcher on the engine pool and discovery from env. */
export function createDefaultToolRegistry(db: Queryable): ToolRegistry {
  return createBuiltinToolRegistry({
    fetcher: new SafeFetcher({ db }),
    discovery: createDiscoveryProvider(),
  });
}
