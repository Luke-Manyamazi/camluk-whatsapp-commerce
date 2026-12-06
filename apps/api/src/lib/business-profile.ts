import { z } from "zod";

/** Columns of public.businesses that describe the business itself. */
export const PROFILE_COLUMNS =
  "industry, description, city, country, phone, email, website, timezone, currency";

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => (value ? value : null));

/**
 * The editable business profile. Every field is optional so a profile can be filled in over
 * time; empty strings are stored as null.
 */
export const businessProfileSchema = z
  .object({
    industry: optionalText(80),
    description: optionalText(1000),
    city: optionalText(80),
    country: optionalText(80),
    phone: optionalText(40),
    email: z
      .union([z.literal(""), z.email().max(254)])
      .nullish()
      .transform((value) => (value ? value.trim().toLowerCase() : null)),
    website: z
      .string()
      .trim()
      .max(255)
      .nullish()
      .transform((value) => {
        if (!value) return null;
        return /^https?:\/\//i.test(value) ? value : `https://${value}`;
      })
      .refine((value) => value === null || URL.canParse(value), "Website must be a valid URL."),
    timezone: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .refine((value) => {
        try {
          new Intl.DateTimeFormat("en", { timeZone: value });
          return true;
        } catch {
          return false;
        }
      }, "Unknown timezone.")
      .optional(),
    currency: z
      .string()
      .trim()
      .transform((value) => value.toUpperCase())
      .pipe(z.string().regex(/^[A-Z]{3}$/, "Currency must be a 3-letter code."))
      .optional(),
  })
  .strict();

export type BusinessProfileInput = z.input<typeof businessProfileSchema>;
export type BusinessProfile = z.output<typeof businessProfileSchema>;

/** Parses a (partial) profile; only keys present in the input are returned. */
export function parseBusinessProfile(
  input: unknown,
): { ok: true; profile: Partial<BusinessProfile> } | { ok: false; message: string } {
  const source = (input ?? {}) as Record<string, unknown>;
  const result = businessProfileSchema.partial().safeParse(source);
  if (!result.success) {
    const issue = result.error.issues[0];
    const field = issue?.path.join(".");
    return { ok: false, message: field ? `${field}: ${issue.message}` : "Invalid profile." };
  }
  const profile: Partial<BusinessProfile> = {};
  for (const key of Object.keys(result.data) as (keyof BusinessProfile)[]) {
    if (key in source) (profile as Record<string, unknown>)[key] = result.data[key];
  }
  return { ok: true, profile };
}

/** Renders a profile as context for the AI engine. Empty fields are left out. */
export function describeBusinessProfile(
  name: string,
  profile: Partial<Record<keyof BusinessProfile, string | null>>,
): string {
  const location = [profile.city, profile.country].filter(Boolean).join(", ");
  const lines = [
    `Name: ${name}`,
    profile.industry ? `Industry: ${profile.industry}` : "",
    profile.description ? `What it does: ${profile.description}` : "",
    location ? `Location: ${location}` : "",
    profile.website ? `Website: ${profile.website}` : "",
    profile.phone ? `Phone: ${profile.phone}` : "",
    profile.email ? `Email: ${profile.email}` : "",
    profile.timezone ? `Timezone: ${profile.timezone}` : "",
    profile.currency ? `Currency: ${profile.currency}` : "",
  ].filter(Boolean);
  return lines.length > 1 ? `About the business:\n${lines.join("\n")}` : "";
}
