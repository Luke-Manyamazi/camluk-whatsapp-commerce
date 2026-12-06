"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { enterDemo } from "@/lib/demo";
import { LogoMark } from "@/components/ui/logo";

/** Entry point for the live demo: switches to sample data and opens the dashboard. */
export default function DemoEntry() {
  const router = useRouter();
  useEffect(() => {
    enterDemo();
    router.replace("/dashboard");
  }, [router]);
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 bg-bg">
      <LogoMark className="size-12 animate-pulse" />
      <p className="text-sm text-fg-muted">Loading the live demo…</p>
    </main>
  );
}
