/**
 * Guardrails for first-contact pitches (docs/ai-engine/08 §8.6). Deterministic checks,
 * applied before a draft is stored. The sender identity, website and opt-out link are
 * added by the system at send time (Milestone 5), so drafts must not contain them.
 */

export interface PitchProblem {
  rule: "placeholder" | "price" | "link" | "length" | "opt_out" | "pressure";
  message: string;
}

const PLACEHOLDER = /\[[^\]\n]{1,40}\]|\{\{[^}]*\}\}|<\s*(name|company|first ?name|business)\s*>/i;
const PRICE =
  /(?:\$|us\$|usd|zwg|zig|zar|r)\s?\d|\d[\d,.]*\s?(?:usd|dollars?|zwg|zig|rand|per month|\/month|\/mo)\b/i;
const LINK = /\bhttps?:\/\/|\bwww\.[a-z0-9-]+\.[a-z]{2,}/i;
const OPT_OUT = /\bunsubscribe\b|\bopt[ -]?out\b/i;
const PRESSURE =
  /\b(act now|limited time|last chance|urgent(ly)?|guarantee(d)?|100% (free|results))\b/i;

export function checkPitch(subject: string, body: string): PitchProblem[] {
  const problems: PitchProblem[] = [];
  const text = `${subject}\n${body}`;
  if (subject.trim().length < 3 || subject.length > 150) {
    problems.push({ rule: "length", message: "Subject must be 3–150 characters." });
  }
  if (body.trim().length < 50 || body.length > 3000) {
    problems.push({ rule: "length", message: "Body must be 50–3000 characters." });
  }
  if (PLACEHOLDER.test(text)) {
    problems.push({
      rule: "placeholder",
      message: "Replace template placeholders with real details.",
    });
  }
  if (PRICE.test(text)) {
    problems.push({
      rule: "price",
      message:
        "Do not quote prices; pricing is discussed by a person and needs the owner's approval.",
    });
  }
  if (LINK.test(text)) {
    problems.push({
      rule: "link",
      message: "Do not include links; the system adds the business's details.",
    });
  }
  if (OPT_OUT.test(text)) {
    problems.push({
      rule: "opt_out",
      message: "Do not write an opt-out line; the system adds one.",
    });
  }
  if (PRESSURE.test(text)) {
    problems.push({ rule: "pressure", message: "Avoid pressure or guarantee language." });
  }
  return problems;
}
