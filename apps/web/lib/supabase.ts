import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (!supabaseUrl) {
  throw new Error("NEXT_PUBLIC_SUPABASE_URL is not configured");
}

if (!supabaseAnonKey) {
  throw new Error("NEXT_PUBLIC_SUPABASE_ANON_KEY is not configured");
}

export type AuthPortal = "business" | "staff";

/**
 * Which portal the current page belongs to. Staff and business logins are separate
 * accounts, so each portal keeps its own session: signing in to the business workspace
 * in one tab no longer signs the staff console out in another, and the reverse.
 */
export function currentAuthPortal(): AuthPortal {
  if (typeof window === "undefined") return "business";
  const { pathname, search } = window.location;
  if (pathname === "/admin" || pathname.startsWith("/admin/")) return "staff";
  // Staff invites and password resets land on shared pages with ?portal=staff.
  if (new URLSearchParams(search).get("portal") === "staff") return "staff";
  return "business";
}

const projectRef = new URL(supabaseUrl).hostname.split(".")[0];
const clients: Partial<Record<AuthPortal, SupabaseClient>> = {};

function clientFor(portal: AuthPortal): SupabaseClient {
  // The business portal keeps Supabase's default storage key, so existing business sessions
  // survive this change; staff get their own key (and sign in once more).
  clients[portal] ??=
    portal === "staff"
      ? createClient(supabaseUrl!, supabaseAnonKey!, {
          auth: { storageKey: `sb-${projectRef}-staff-auth-token` },
        })
      : createClient(supabaseUrl!, supabaseAnonKey!);
  return clients[portal];
}

/** The Supabase client for the current page's portal. */
export const supabase: SupabaseClient = new Proxy({} as SupabaseClient, {
  get(_target, property) {
    const client = clientFor(currentAuthPortal());
    const value: unknown = Reflect.get(client, property, client);
    return typeof value === "function"
      ? (value as (...args: unknown[]) => unknown).bind(client)
      : value;
  },
});
