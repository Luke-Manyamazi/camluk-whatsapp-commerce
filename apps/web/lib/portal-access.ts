const API_URL = (
  process.env.NEXT_PUBLIC_API_URL || "https://camluk-whatsapp-commerce-api.onrender.com"
).replace(/\/$/, "");

export type Portal = "business" | "platform";

/**
 * What a signed-in account may open:
 *  ok:       the portal it asked for
 *  staff:    a Camluk staff account (belongs in /admin)
 *  business: a business account (belongs in the business app)
 *  none:     neither (no business membership and no staff access)
 *  error:    the API couldn't be reached
 */
export type PortalVerdict = "ok" | "staff" | "business" | "none" | "error";

export const portalFor = (pathname: string): Portal =>
  pathname === "/admin" || pathname.startsWith("/admin/") ? "platform" : "business";

async function allowed(path: string, token: string): Promise<boolean> {
  const response = await fetch(`${API_URL}${path}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (response.status >= 500) throw new Error(`API error ${response.status}`);
  return response.ok;
}

const isStaff = (token: string) => allowed("/api/platform/me", token);
const isBusinessMember = (token: string) => allowed("/api/auth/test", token);

// One check per account and portal per page load; cleared on sign-out.
const cache = new Map<string, PortalVerdict>();

export function clearPortalAccessCache() {
  cache.clear();
}

export async function checkPortalAccess(
  portal: Portal,
  userId: string,
  token: string,
): Promise<PortalVerdict> {
  const key = `${userId}:${portal}`;
  const cached = cache.get(key);
  if (cached) return cached;
  let verdict: PortalVerdict;
  try {
    if (portal === "platform") {
      verdict = (await isStaff(token))
        ? "ok"
        : (await isBusinessMember(token))
          ? "business"
          : "none";
    } else {
      verdict = (await isBusinessMember(token)) ? "ok" : (await isStaff(token)) ? "staff" : "none";
    }
  } catch {
    return "error"; // not cached, so a retry checks again
  }
  cache.set(key, verdict);
  return verdict;
}
