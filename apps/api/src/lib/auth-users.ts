import type { User } from "@supabase/supabase-js";
import { supabase } from "./supabase.js";

/** Finds a login by email (case-insensitive), paging through Supabase Auth users. */
export async function findUserByEmail(email: string): Promise<User | null> {
  const wanted = email.trim().toLowerCase();
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    const match = data.users.find((user) => user.email?.toLowerCase() === wanted);
    if (match) return match;
    if (data.users.length < 200) return null;
  }
  return null;
}

/**
 * Where an invited person sets their password. Business users land on /reset-password;
 * staff on the staff variant. The origin is only trusted if it is an allowed CORS origin.
 */
export function inviteRedirect(
  origin: string | undefined,
  portal: "business" | "staff" = "business",
): string | undefined {
  const allowed = (process.env.CORS_ORIGINS || "http://localhost:3000")
    .split(",")
    .map((value) => value.trim().replace(/\/+$/, ""))
    .filter(Boolean);
  const base = origin && allowed.includes(origin) ? origin : allowed[0];
  if (!base) return undefined;
  return `${base}/reset-password${portal === "staff" ? "?portal=staff" : ""}`;
}
