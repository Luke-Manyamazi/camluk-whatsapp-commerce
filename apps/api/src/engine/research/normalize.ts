/** Normalisation used for deduplicating prospects and classifying contact points. */

const COMPANY_SUFFIXES =
  /\b(private limited|pvt ltd|pvt|ltd|limited|llc|inc|incorporated|plc|co|company|corp|corporation|t\/a|zimbabwe|zim)\b/g;

/** "ABC Trading (Pvt) Ltd." and "abc trading" normalise to the same key. */
export function normalizeCompanyName(name: string): string {
  const key = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/&/g, " and ")
    .replace(/[()[\]{}.,'"’`]/g, " ")
    .replace(COMPANY_SUFFIXES, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
  return key || name.trim().toLowerCase().slice(0, 200);
}

/** Lower-cased host without "www.", or null if the value is not a usable web address. */
export function normalizeDomain(value: string | null | undefined): string | null {
  if (!value) return null;
  const candidate = /^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `https://${value}`;
  try {
    const url = new URL(candidate);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    const host = url.hostname
      .toLowerCase()
      .replace(/^www\./, "")
      .replace(/\.$/, "");
    return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host) && !/^\d+(\.\d+){3}$/.test(host) ? host : null;
  } catch {
    return null;
  }
}

const GENERIC_LOCAL_PARTS = new Set([
  "info",
  "hello",
  "contact",
  "enquiries",
  "enquiry",
  "inquiries",
  "admin",
  "office",
  "reception",
  "mail",
]);
const ROLE_LOCAL_PARTS = new Set([
  "sales",
  "marketing",
  "accounts",
  "finance",
  "operations",
  "hr",
  "support",
  "bookings",
  "orders",
  "ceo",
  "md",
  "manager",
]);

/** generic (info@), role (sales@) or personal (jane.doe@) — personal is used sparingly. */
export function classifyEmail(email: string): "generic" | "role" | "personal" {
  const local = email.split("@")[0]?.toLowerCase() ?? "";
  if (GENERIC_LOCAL_PARTS.has(local)) return "generic";
  if (ROLE_LOCAL_PARTS.has(local)) return "role";
  return "personal";
}
