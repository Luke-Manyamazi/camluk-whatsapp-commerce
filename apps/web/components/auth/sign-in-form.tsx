"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { exitDemo } from "@/lib/demo";
import { clearPortalAccessCache } from "@/lib/portal-access";
import { cn } from "@/lib/cn";

const API_URL = (
  process.env.NEXT_PUBLIC_API_URL || "https://camluk-whatsapp-commerce-api.onrender.com"
).replace(/\/$/, "");

export type Portal = "business" | "platform";

const field =
  "h-12 w-full rounded-xl border border-line-strong bg-surface px-4 text-fg outline-none transition focus:border-brand focus:ring-4 focus:ring-brand/15";

async function isPlatformAdmin(headers: HeadersInit): Promise<boolean> {
  const response = await fetch(`${API_URL}/api/platform/me`, { headers });
  if (!response.ok) return false;
  const me = (await response.json()) as { role?: string };
  return me.role === "super_admin" || me.role === "support_admin";
}

/** Only follow a ?next= path that stays inside the portal the user signed in to. */
function safeNext(next: string | null, portal: Portal): string {
  const home = portal === "platform" ? "/admin" : "/dashboard";
  if (!next || !next.startsWith("/") || next.startsWith("//")) return home;
  const inAdmin = next === "/admin" || next.startsWith("/admin/");
  if (portal === "platform" ? !inAdmin || next.startsWith("/admin/login") : inAdmin) return home;
  return next;
}

/**
 * Email + password sign-in for one portal. Business users and Camluk staff use separate
 * screens: an account is signed straight back out if it belongs to the other portal.
 */
export default function SignInForm({ portal }: { portal: Portal }) {
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<{ text: string; staffLink?: boolean } | null>(null);
  const reason = params.get("reason");
  const notice =
    reason === "no-business"
      ? "Your account isn't linked to a business workspace yet. Ask the EzGro team to add you, then sign in again."
      : reason === "no-staff-access"
        ? "That account doesn't have Camluk staff access. Sign in with your staff account."
        : null;

  async function fail(text: string, staffLink = false) {
    await supabase.auth.signOut();
    setError({ text, staffLink });
    setLoading(false);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError(null);
    exitDemo(); // a real sign-in always leaves the sample-data demo

    clearPortalAccessCache();
    const { data, error: signInError } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    if (signInError) {
      setError({ text: signInError.message });
      setLoading(false);
      return;
    }
    const token = data.session?.access_token;
    if (!token) return fail("Sign-in succeeded, but no access token was returned.");
    const headers = { Authorization: `Bearer ${token}` };

    try {
      if (portal === "platform") {
        if (!(await isPlatformAdmin(headers)))
          return fail("This account doesn't have Camluk staff access.");
      } else {
        const membership = await fetch(`${API_URL}/api/auth/test`, { headers });
        if (!membership.ok) {
          if (await isPlatformAdmin(headers))
            return fail("This is a Camluk staff account. Use the staff sign-in instead.", true);
          const body = (await membership.json().catch(() => ({}))) as { message?: string };
          return fail(body.message || "This account isn't linked to a business workspace.");
        }
      }
    } catch {
      return fail("Couldn't reach EzGro. Check your connection and try again.");
    }

    router.replace(safeNext(params.get("next"), portal));
    router.refresh();
  }

  return (
    <>
      {notice && !error && (
        <div
          role="status"
          className="mb-5 rounded-lg border border-info/30 bg-info/10 px-4 py-3 text-sm text-fg"
        >
          {notice}
        </div>
      )}
      <form onSubmit={submit} className="space-y-5">
        <div>
          <label htmlFor="email" className="mb-2 block text-sm font-medium text-fg-soft">
            {portal === "platform" ? "Staff email" : "Email"}
          </label>
          <input
            id="email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoComplete="email"
            className={field}
            placeholder={portal === "platform" ? "you@camluk.co.zw" : "you@yourbusiness.co.zw"}
          />
        </div>
        <div>
          <label htmlFor="password" className="mb-2 block text-sm font-medium text-fg-soft">
            Password
          </label>
          <input
            id="password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            autoComplete="current-password"
            className={field}
            placeholder="••••••••"
          />
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-lg border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger"
          >
            {error.text}
            {error.staffLink && (
              <>
                {" "}
                <Link href="/admin/login" className="font-semibold underline underline-offset-2">
                  Go to staff sign-in
                </Link>
              </>
            )}
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          className={cn(
            "h-12 w-full rounded-xl font-semibold transition disabled:cursor-not-allowed disabled:opacity-50",
            portal === "platform"
              ? "bg-fg text-bg hover:opacity-90"
              : "bg-brand text-brand-fg shadow-[var(--shadow-glow)] hover:bg-brand-hover",
          )}
        >
          {loading ? "Signing in…" : portal === "platform" ? "Sign in to Platform" : "Sign in"}
        </button>
      </form>

      <div className="mt-5 text-center">
        <Link
          href={portal === "platform" ? "/forgot-password?portal=staff" : "/forgot-password"}
          className="text-sm text-fg-muted underline-offset-4 hover:text-fg hover:underline"
        >
          Forgot your password?
        </Link>
      </div>
    </>
  );
}
