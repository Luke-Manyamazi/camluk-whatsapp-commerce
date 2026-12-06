import type { GrowthProfile } from "./profile.js";

/**
 * Explainable prospect scoring (docs/ai-engine/08 §8.4). The model rates individual,
 * evidence-backed signals; this code turns ratings into a number. Same ratings, same
 * score — always.
 */

export type Match = "yes" | "partial" | "no" | "unknown";
export type Strength = "strong" | "some";

export interface ScoreRatings {
  fit: { industry: Match; size: Match; region: Match };
  needSignals: Array<{ signal: string; strength: Strength; evidenceId: string; note: string }>;
  disqualifiedReason?: string | null;
}

export interface ScoreFacts {
  /** Business contact points that are not suppressed. */
  contacts: { emails: number; phonesOnly: number };
  /** Evidence pages recorded for this prospect, and how many are under 90 days old. */
  evidence: { total: number; recent: number };
}

export interface ScoreResult {
  score: number;
  qualified: boolean;
  disqualified: boolean;
  components: { fit: number; need: number; reach: number; confidence: number };
  explanation: string[];
}

const MATCH_VALUE: Record<Match, number> = { yes: 1, partial: 0.5, unknown: 0.4, no: 0 };
const STRENGTH_VALUE: Record<Strength, number> = { strong: 0.6, some: 0.3 };

const round2 = (value: number) => Math.round(value * 100) / 100;

export function scoreProspect(
  ratings: ScoreRatings,
  facts: ScoreFacts,
  profile: GrowthProfile,
): ScoreResult {
  const explanation: string[] = [];
  if (ratings.disqualifiedReason) {
    return {
      score: 0,
      qualified: false,
      disqualified: true,
      components: { fit: 0, need: 0, reach: 0, confidence: 0 },
      explanation: [`Disqualified: ${ratings.disqualifiedReason}`],
    };
  }

  const fit =
    (MATCH_VALUE[ratings.fit.industry] * 2 +
      MATCH_VALUE[ratings.fit.size] +
      MATCH_VALUE[ratings.fit.region]) /
    4;
  explanation.push(
    `Fit ${round2(fit)}: industry ${ratings.fit.industry}, size ${ratings.fit.size}, region ${ratings.fit.region}.`,
  );

  // Independent signals combine with diminishing returns: 1 - Π(1 - s).
  const known = new Set(profile.icp.needSignals);
  const counted = new Map<string, number>();
  for (const signal of ratings.needSignals) {
    if (!known.has(signal.signal)) continue;
    counted.set(
      signal.signal,
      Math.max(counted.get(signal.signal) ?? 0, STRENGTH_VALUE[signal.strength]),
    );
  }
  const need = 1 - [...counted.values()].reduce((remaining, s) => remaining * (1 - s), 1);
  explanation.push(
    counted.size
      ? `Need ${round2(need)} from ${[...counted.keys()].join(", ")}.`
      : "Need 0: no evidenced need signals from the profile.",
  );

  const reach = facts.contacts.emails > 0 ? 1 : facts.contacts.phonesOnly > 0 ? 0.5 : 0;
  explanation.push(
    reach === 1
      ? "Reachable by email."
      : reach === 0.5
        ? "Phone contact only."
        : "No usable business contact.",
  );

  const confidence = Math.min(
    1,
    0.7 + 0.1 * facts.evidence.recent + 0.05 * (facts.evidence.total - facts.evidence.recent),
  );
  explanation.push(
    `Confidence ${round2(confidence)} from ${facts.evidence.total} evidence page(s).`,
  );

  const { weights } = profile;
  const score = Math.max(
    0,
    Math.min(
      100,
      Math.round(
        100 * (weights.fit * fit + weights.need * need + weights.reach * reach) * confidence,
      ),
    ),
  );
  return {
    score,
    qualified: score >= profile.qualifyThreshold && reach > 0,
    disqualified: false,
    components: { fit: round2(fit), need: round2(need), reach, confidence: round2(confidence) },
    explanation,
  };
}
