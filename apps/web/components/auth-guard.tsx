"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { RotateCw } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { isDemoMode } from "@/lib/demo";
import { checkPortalAccess, clearPortalAccessCache, portalFor } from "@/lib/portal-access";

// Private areas of the app. Anything else (the landing page, sign-in screens, and unknown
// addresses, which show the 404 page) renders without a session.
const PRIVATE_PREFIXES = [
  "/dashboard",
  "/conversations",
  "/leads",
  "/customers",
  "/services",
  "/automation",
  "/engine",
  "/settings",
  "/help",
  "/admin",
];
const SIGN_IN_PATHS = new Set(["/admin/login"]);

const isPrivate = (pathname: string) =>
  !SIGN_IN_PATHS.has(pathname) &&
  PRIVATE_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));

/** Signed-out visitors go to the sign-in screen of the portal they were trying to reach. */
const signInFor = (pathname: string, reason?: string) => {
  const base = portalFor(pathname) === "platform" ? "/admin/login" : "/login";
  const params = new URLSearchParams({ next: pathname });
  if (reason) params.set("reason", reason);
  return `${base}?${params.toString()}`;
};

const subscribeNoop = () => () => {};

type Status = "checking" | "slow" | "allowed" | "error";

/**
 * Lets a page render only when someone is signed in *and* their account belongs to this part
 * of the app: business accounts in the business app, Camluk staff in /admin. Anyone else is
 * sent to the right place, or signed out with a reason.
 */
export default function AuthGuard({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  // The demo needs no account; it never touches real data (see lib/demo.ts). Read through
  // useSyncExternalStore so the server render and hydration agree.
  const demo = useSyncExternalStore(subscribeNoop, isDemoMode, () => false);
  const isPublicPath = !isPrivate(pathname) || demo;
  const portal = portalFor(pathname);
  const [state, setState] = useState<{ key: string; status: Status }>({
    key: "",
    status: "checking",
  });
  const [attempt, setAttempt] = useState(0);
  const key = `${portal}:${attempt}`;
  const status: Status = state.key === key ? state.status : "checking";

  useEffect(() => {
    if (!isPrivate(pathname) || isDemoMode()) return;
    let active = true;
    const slowTimer = window.setTimeout(() => {
      if (active)
        setState((s) => (s.key === key && s.status !== "checking" ? s : { key, status: "slow" }));
    }, 2500);

    async function check() {
      const { data } = await supabase.auth.getSession();
      if (!active) return;
      const session = data.session;
      if (!session) {
        router.replace(signInFor(pathname));
        return;
      }
      const verdict = await checkPortalAccess(portal, session.user.id, session.access_token);
      if (!active) return;
      if (verdict === "ok") return setState({ key, status: "allowed" });
      if (verdict === "error") return setState({ key, status: "error" });
      if (verdict === "staff") return router.replace("/admin");
      if (verdict === "business") return router.replace("/dashboard");
      clearPortalAccessCache();
      await supabase.auth.signOut();
      router.replace(
        signInFor(pathname, portal === "platform" ? "no-staff-access" : "no-business"),
      );
    }

    void check();

    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (!session || event === "SIGNED_OUT") {
        clearPortalAccessCache();
        router.replace(signInFor(pathname));
      }
    });

    return () => {
      active = false;
      window.clearTimeout(slowTimer);
      listener.subscription.unsubscribe();
    };
  }, [pathname, portal, router, key]);

  if (isPublicPath || status === "allowed") return <>{children}</>;

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 bg-bg px-6 text-center">
      <span className="bg-gradient-brand size-10 animate-pulse rounded-2xl shadow-[var(--shadow-glow)]" />
      {status === "slow" && (
        <p className="text-sm text-fg-muted">Connecting to EzGro… this can take a few seconds.</p>
      )}
      {status === "error" && (
        <div className="space-y-3">
          <p className="text-sm text-fg-muted">We couldn&apos;t reach EzGro just now.</p>
          <button
            type="button"
            onClick={() => setAttempt((n) => n + 1)}
            className="inline-flex items-center gap-2 rounded-xl border border-line-strong px-4 py-2 text-sm font-semibold text-fg transition hover:bg-surface-2"
          >
            <RotateCw className="size-4" /> Try again
          </button>
        </div>
      )}
    </main>
  );
}
