"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { supabase } from "@/lib/supabase";
import { isDemoMode } from "@/lib/demo";

const PUBLIC_PATHS = new Set([
  "/",
  "/demo",
  "/login",
  "/admin/login",
  "/forgot-password",
  "/reset-password",
]);

/** Signed-out visitors go to the sign-in screen of the portal they were trying to reach. */
const signInFor = (pathname: string) =>
  `${pathname === "/admin" || pathname.startsWith("/admin/") ? "/admin/login" : "/login"}?next=${encodeURIComponent(pathname)}`;

const subscribeNoop = () => () => {};

export default function AuthGuard({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  // The demo needs no account; it never touches real data (see lib/demo.ts). Read through
  // useSyncExternalStore so the server render and hydration agree.
  const demo = useSyncExternalStore(subscribeNoop, isDemoMode, () => false);
  const isPublicPath = PUBLIC_PATHS.has(pathname) || demo;
  const [checking, setChecking] = useState(!isPublicPath);

  useEffect(() => {
    // Public pages render immediately (see the render branch below), so no state change is needed here.
    if (PUBLIC_PATHS.has(pathname) || isDemoMode()) return;

    let active = true;

    async function checkSession() {
      const { data } = await supabase.auth.getSession();

      if (!active) return;

      if (!data.session) {
        router.replace(signInFor(pathname));
        return;
      }

      setChecking(false);
    }

    void checkSession();

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!session) {
        router.replace(signInFor(pathname));
      } else {
        setChecking(false);
      }
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, [pathname, router]);

  if (isPublicPath || !checking) {
    return <>{children}</>;
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-bg">
      <span className="bg-gradient-brand size-10 animate-pulse rounded-2xl shadow-[var(--shadow-glow)]" />
    </main>
  );
}
