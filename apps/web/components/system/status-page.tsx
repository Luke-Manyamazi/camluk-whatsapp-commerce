"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { motion } from "motion/react";
import { ArrowLeft, Home, LifeBuoy } from "lucide-react";
import { CompanyBadge, Logo } from "@/components/ui/logo";
import { ThemeToggle } from "@/components/shell/theme";

/** Shared frame for the 404 and error pages: brand, a big code, a message and ways out. */
export default function StatusPage({
  code,
  title,
  message,
  actions,
}: {
  code: string;
  title: string;
  message: string;
  actions?: ReactNode;
}) {
  const pathname = usePathname() ?? "/";
  const staff = pathname === "/admin" || pathname.startsWith("/admin/");
  const home = staff ? "/admin" : "/dashboard";
  const help = staff ? "/admin/help" : "/help";

  return (
    <main className="relative flex min-h-screen flex-col overflow-hidden bg-bg">
      <div className="bg-grid pointer-events-none absolute inset-0 opacity-60 [mask-image:radial-gradient(ellipse_at_center,black_10%,transparent_70%)]" />
      <div className="bg-gradient-brand pointer-events-none absolute left-1/2 top-1/3 size-[28rem] -translate-x-1/2 -translate-y-1/2 rounded-full opacity-[0.12] blur-[120px]" />

      <header className="relative flex items-center justify-between px-5 py-5 sm:px-8">
        <Link href="/" aria-label="EzGro BusinessOS home">
          <Logo />
        </Link>
        <ThemeToggle />
      </header>

      <section className="relative mx-auto flex w-full max-w-xl flex-1 flex-col items-center justify-center px-6 pb-20 text-center">
        <motion.p
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
          className="text-gradient-brand select-none font-display text-[clamp(6rem,22vw,11rem)] font-extrabold leading-none tracking-tight"
          aria-hidden
        >
          {code}
        </motion.p>
        <motion.h1
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1, duration: 0.5 }}
          className="mt-4 text-2xl font-bold text-fg sm:text-3xl"
        >
          {title}
        </motion.h1>
        <motion.p
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.18, duration: 0.5 }}
          className="mt-3 text-fg-muted"
        >
          {message}
        </motion.p>
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.26, duration: 0.5 }}
          className="mt-8 flex flex-wrap items-center justify-center gap-3"
        >
          {actions}
          <Link
            href={home}
            className="inline-flex h-11 items-center gap-2 rounded-xl bg-brand px-5 text-sm font-semibold text-brand-fg shadow-[var(--shadow-glow)] transition hover:bg-brand-hover"
          >
            <Home className="size-4" /> {staff ? "Back to the console" : "Go to your dashboard"}
          </Link>
          <button
            type="button"
            onClick={() => window.history.back()}
            className="inline-flex h-11 items-center gap-2 rounded-xl border border-line-strong px-5 text-sm font-semibold text-fg transition hover:bg-surface-2"
          >
            <ArrowLeft className="size-4" /> Go back
          </button>
        </motion.div>
        <Link
          href={help}
          className="mt-6 inline-flex items-center gap-1.5 text-sm text-fg-muted transition hover:text-fg"
        >
          <LifeBuoy className="size-4" /> {staff ? "Staff guide" : "Help & guides"}
        </Link>
      </section>

      <footer className="relative pb-6 text-center text-xs text-fg-subtle">
        <CompanyBadge size="xs" label="EzGro BusinessOS · a product of" />
      </footer>
    </main>
  );
}
