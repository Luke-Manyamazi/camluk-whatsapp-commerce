import { z } from "zod";
import type { Queryable } from "../db.js";

/**
 * A business's growth profile: who it sells to (ICP), how scores are weighted, and the
 * qualification threshold. Docs: docs/ai-engine/08 §8.3–8.4.
 */
export const growthProfileSchema = z
  .object({
    icp: z
      .object({
        regions: z.array(z.string().trim().min(1).max(60)).max(30),
        industries: z.array(z.string().trim().min(1).max(60)).min(1).max(40),
        sizes: z.array(z.string().trim().min(1).max(60)).max(10),
        needSignals: z
          .array(z.string().regex(/^[a-z][a-z0-9_]{2,60}$/))
          .min(1)
          .max(30),
        disqualifiers: z.array(z.string().trim().min(1).max(80)).max(20),
      })
      .strict(),
    weights: z
      .object({
        fit: z.number().min(0).max(1),
        need: z.number().min(0).max(1),
        reach: z.number().min(0).max(1),
      })
      .strict()
      .refine((w) => Math.abs(w.fit + w.need + w.reach - 1) < 0.001, "Weights must add up to 1."),
    qualifyThreshold: z.number().int().min(1).max(100),
  })
  .strict();

export type GrowthProfile = z.infer<typeof growthProfileSchema>;

/** Camluk's profile from camluk.co.za (doc 08 §8.3); used when a business has none. */
export const DEFAULT_GROWTH_PROFILE: GrowthProfile = {
  icp: {
    regions: ["Harare", "Bulawayo", "Zimbabwe", "Southern Africa"],
    industries: [
      "retail and shops",
      "restaurants",
      "butcheries",
      "schools",
      "salons and services",
      "farms and agriculture",
      "healthcare",
      "professional services",
      "logistics",
      "manufacturing",
    ],
    sizes: ["startup", "small business", "growing company"],
    needSignals: [
      "relies_on_paper_or_spreadsheets",
      "orders_or_enquiries_via_whatsapp_or_phone",
      "no_or_outdated_website",
      "manual_bookings_or_attendance",
      "multiple_branches_without_shared_system",
      "stock_or_job_tracking_by_hand",
      "visible_it_issues_or_no_it_staff",
    ],
    disqualifiers: [
      "government entity",
      "competing IT or software company",
      "no business contact available",
    ],
  },
  weights: { fit: 0.3, need: 0.5, reach: 0.2 },
  qualifyThreshold: 60,
};

export async function loadGrowthProfile(db: Queryable, businessId: string): Promise<GrowthProfile> {
  const { rows } = await db.query<{
    icp: GrowthProfile["icp"];
    weights: GrowthProfile["weights"];
    qualify_threshold: number;
  }>(
    `select icp, weights, qualify_threshold from public.business_growth_profiles where business_id = $1`,
    [businessId],
  );
  if (!rows[0]) return DEFAULT_GROWTH_PROFILE;
  const parsed = growthProfileSchema.safeParse({
    icp: rows[0].icp,
    weights: rows[0].weights,
    qualifyThreshold: rows[0].qualify_threshold,
  });
  return parsed.success ? parsed.data : DEFAULT_GROWTH_PROFILE;
}
