/**
 * Camluk staff accounts must use a Camluk business address. Domains come from
 * STAFF_EMAIL_DOMAINS (comma-separated), defaulting to camluk.co.zw. Subdomains are not
 * accepted: "x@mail.camluk.co.zw" and "x@camluk.co.zw.evil.com" are both rejected.
 */
export function staffEmailDomains(env: string | undefined = process.env.STAFF_EMAIL_DOMAINS) {
  const domains = (env ?? "camluk.co.zw")
    .split(",")
    .map((domain) => domain.trim().toLowerCase().replace(/^@/, ""))
    .filter(Boolean);
  return domains.length > 0 ? domains : ["camluk.co.zw"];
}

export function normaliseEmail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 254 ? email : null;
}

export function isStaffEmail(email: string, domains = staffEmailDomains()): boolean {
  const at = email.lastIndexOf("@");
  if (at <= 0) return false;
  return domains.includes(email.slice(at + 1).toLowerCase());
}
