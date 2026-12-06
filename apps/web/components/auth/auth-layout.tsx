"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { motion } from "motion/react";
import { Activity, Building2, Check, Lock, ShieldCheck, Sparkles } from "lucide-react";
import { CompanyBadge, CompanyLink, Logo } from "@/components/ui/logo";
import { ThemeToggle } from "@/components/shell/theme";

const POINTS = [
  "Answer every WhatsApp customer in seconds",
  "Turn chats into leads and customers automatically",
  "Let the AI engine find and pitch new business",
  "Approve every campaign before anything is sent",
];

const STAFF_POINTS = [
  { icon: Building2, text: "Onboard and manage every business tenant" },
  { icon: Activity, text: "Configure WhatsApp channels and automation" },
  { icon: ShieldCheck, text: "Every platform action is recorded in the audit log" },
];

/** Camluk staff sign-in frame: deliberately distinct from the customer-facing screens. */
function StaffLayout({ children }: { children: ReactNode }) {
  return (
    <main className="grid min-h-screen bg-bg lg:grid-cols-[1fr_1.05fr]">
      <section className="relative order-2 flex flex-col px-5 py-6 sm:px-10 lg:order-1">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-2.5">
            <Logo />
            <span className="rounded-md border border-line-strong bg-surface-2 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-fg-muted">
              Console
            </span>
          </span>
          <ThemeToggle />
        </div>
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
          className="mx-auto my-auto w-full max-w-sm py-10"
        >
          {children}
        </motion.div>
        <p className="flex items-center justify-center gap-1.5 text-xs text-fg-subtle">
          <Lock className="size-3" /> Restricted to authorised Camluk staff. Access is monitored.
        </p>
      </section>

      <aside className="relative order-1 hidden overflow-hidden border-l border-white/5 bg-[#0b0d12] p-12 text-white lg:order-2 lg:flex lg:flex-col">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_80%_10%,rgba(255,122,26,0.18),transparent_45%),radial-gradient(circle_at_10%_90%,rgba(99,102,241,0.16),transparent_50%)]" />
        <div className="bg-grid absolute inset-0 opacity-[0.07] [mask-image:radial-gradient(ellipse_at_center,black,transparent_75%)]" />
        <p className="relative flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-white/50">
          <span className="size-1.5 animate-pulse rounded-full bg-emerald-400" /> Platform control
          centre
        </p>
        <div className="relative my-auto max-w-md">
          <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.5 }}
            className="mb-8 grid size-14 place-items-center rounded-2xl border border-white/10 bg-white/5 backdrop-blur"
          >
            <ShieldCheck className="size-7 text-[#ff9a3d]" />
          </motion.div>
          <motion.h2
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
            className="text-4xl font-bold leading-tight"
          >
            Run the platform
            <br />
            <span className="text-white/50">behind every business.</span>
          </motion.h2>
          <ul className="mt-8 space-y-3">
            {STAFF_POINTS.map(({ icon: Icon, text }, i) => (
              <motion.li
                key={text}
                initial={{ opacity: 0, x: 12 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.2 + i * 0.08 }}
                className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm text-white/75"
              >
                <Icon className="size-4 shrink-0 text-[#ff9a3d]" />
                {text}
              </motion.li>
            ))}
          </ul>
        </div>
        <div className="relative flex flex-wrap items-center justify-between gap-3">
          <CompanyBadge inverted size="xs" />
          <span className="text-[11px] text-white/35">
            EzGro platform console · Internal use only
          </span>
        </div>
      </aside>
    </main>
  );
}

/** Split-screen frame for sign-in, password reset and similar pages. */
export default function AuthLayout({
  children,
  variant = "business",
}: {
  children: ReactNode;
  variant?: "business" | "staff";
}) {
  if (variant === "staff") return <StaffLayout>{children}</StaffLayout>;
  return (
    <main className="grid min-h-screen bg-bg lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden overflow-hidden bg-[#120b05] p-12 text-white lg:flex lg:flex-col">
        <div className="bg-gradient-brand absolute -left-32 -top-32 size-[28rem] rounded-full opacity-40 blur-[120px]" />
        <div className="bg-gradient-brand absolute -bottom-40 right-0 size-96 rounded-full opacity-25 blur-[120px]" />
        <div className="bg-grid absolute inset-0 opacity-[0.06] [mask-image:radial-gradient(ellipse_at_top_left,black,transparent_70%)]" />
        <div className="relative flex flex-col items-start">
          <Link href="/" aria-label="EzGro BusinessOS home">
            <Logo inverted />
          </Link>
          <CompanyBadge inverted size="xs" className="mt-3" />
        </div>
        <div className="relative my-auto max-w-md">
          <motion.h2
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
            className="text-4xl font-bold leading-tight"
          >
            Sell on WhatsApp.
            <br />
            <span className="text-gradient-brand">Grow on autopilot.</span>
          </motion.h2>
          <ul className="mt-8 space-y-4">
            {POINTS.map((point, i) => (
              <motion.li
                key={point}
                initial={{ opacity: 0, x: -12 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.2 + i * 0.08 }}
                className="flex items-center gap-3 text-white/80"
              >
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-white/10">
                  <Check className="size-3.5 text-[#ff9a3d]" />
                </span>
                {point}
              </motion.li>
            ))}
          </ul>
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.6 }}
            className="mt-10 rounded-2xl border border-white/10 bg-white/5 p-5 backdrop-blur"
          >
            <p className="flex items-center gap-2 text-sm font-semibold">
              <ShieldCheck className="size-4 text-[#ff9a3d]" /> Controlled autonomy
            </p>
            <p className="mt-1.5 text-sm text-white/65">
              The AI engine proposes; you decide. Every outreach campaign waits for your approval.
            </p>
          </motion.div>
        </div>
        <p className="relative text-xs text-white/40">
          © {new Date().getFullYear()} <CompanyLink />. EzGro BusinessOS is a product of{" "}
          <CompanyLink />.
        </p>
      </aside>

      <section className="relative flex flex-col px-5 py-6 sm:px-10">
        <div className="flex items-center justify-between">
          <Link href="/" className="lg:invisible">
            <Logo />
          </Link>
          <div className="flex items-center gap-2">
            <Link
              href="/demo"
              className="hidden items-center gap-1.5 rounded-xl border border-line px-3 py-2 text-xs font-semibold text-fg-muted transition hover:text-fg sm:flex"
            >
              <Sparkles className="size-3.5 text-brand-ink" /> Try the demo
            </Link>
            <ThemeToggle />
          </div>
        </div>
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
          className="mx-auto my-auto w-full max-w-sm py-10"
        >
          {children}
        </motion.div>
      </section>
    </main>
  );
}
