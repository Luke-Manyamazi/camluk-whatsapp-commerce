"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { motion } from "motion/react";
import { Check, ShieldCheck, Sparkles } from "lucide-react";
import { Logo, LogoMark } from "@/components/ui/logo";
import { ThemeToggle } from "@/components/shell/theme";

const POINTS = [
  "Answer every WhatsApp customer in seconds",
  "Turn chats into leads and customers automatically",
  "Let the AI engine find and pitch new business",
  "Approve every campaign before anything is sent",
];

/** Split-screen frame for sign-in, password reset and similar pages. */
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="grid min-h-screen bg-bg lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden overflow-hidden bg-[#120b05] p-12 text-white lg:flex lg:flex-col">
        <div className="bg-gradient-brand absolute -left-32 -top-32 size-[28rem] rounded-full opacity-40 blur-[120px]" />
        <div className="bg-gradient-brand absolute -bottom-40 right-0 size-96 rounded-full opacity-25 blur-[120px]" />
        <div className="bg-grid absolute inset-0 opacity-[0.06] [mask-image:radial-gradient(ellipse_at_top_left,black,transparent_70%)]" />
        <Link href="/" className="relative flex items-center gap-2.5">
          <LogoMark />
          <span className="font-display text-xl font-bold">Camluk</span>
        </Link>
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
          © {new Date().getFullYear()} Camluk Technologies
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
