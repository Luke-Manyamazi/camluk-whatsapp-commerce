"use client";

import Link from "next/link";
import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import {
  ArrowRight,
  BarChart3,
  Bot,
  Check,
  ChevronDown,
  FileSearch,
  Inbox,
  Mail,
  MessageCircle,
  MessagesSquare,
  PenLine,
  Phone,
  Play,
  Radar,
  Send,
  ShieldCheck,
  Sparkles,
  Target,
  Users,
  Workflow,
  type LucideIcon,
} from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { COMPANY_URL, CompanyLink, Logo } from "@/components/ui/logo";
import { ThemeToggle } from "@/components/shell/theme";
import { cn } from "@/lib/cn";

const WHATSAPP =
  "https://wa.me/263718604286?text=Hi%2C%20I%27d%20like%20to%20know%20more%20about%20EzGro%20BusinessOS";
const PHONE = "tel:+263718604286";
const PHONE_LABEL = "+263 71 860 4286";
const EMAIL = "mailto:info@camluk.co.zw?subject=EzGro%20BusinessOS";

const ease = [0.22, 1, 0.36, 1] as const;
const reveal = {
  initial: { opacity: 0, y: 24 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: "-80px" },
  transition: { duration: 0.6, ease },
};

function SectionTitle({
  eyebrow,
  title,
  body,
}: {
  eyebrow: string;
  title: React.ReactNode;
  body?: string;
}) {
  return (
    <motion.div {...reveal} className="mx-auto max-w-2xl text-center">
      <span className="inline-flex items-center gap-2 rounded-full border border-brand/25 bg-brand-soft px-3 py-1 text-xs font-semibold text-brand-ink">
        <Sparkles className="size-3.5" /> {eyebrow}
      </span>
      <h2 className="mt-4 text-3xl font-bold text-fg md:text-5xl">{title}</h2>
      {body && <p className="mt-4 text-base text-fg-muted md:text-lg">{body}</p>}
    </motion.div>
  );
}

// ---------------------------------------------------------------------------

function useSignedIn() {
  const session = useQuery({
    queryKey: ["auth", "session"],
    queryFn: async () => Boolean((await supabase.auth.getSession()).data.session),
    staleTime: 60_000,
  });
  return session.data === true;
}

function Nav() {
  const [open, setOpen] = useState(false);
  const signedIn = useSignedIn();
  const links = [
    ["Features", "#features"],
    ["AI engine", "#engine"],
    ["How it works", "#how-it-works"],
    ["Pricing", "#pricing"],
    ["FAQ", "#faq"],
  ];
  return (
    <header className="fixed inset-x-0 top-0 z-50 border-b border-line/60 bg-bg/70 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-6 px-5">
        <Link href="/" aria-label="EzGro BusinessOS home">
          <Logo />
        </Link>
        <nav className="ml-6 hidden items-center gap-1 md:flex">
          {links.map(([label, href]) => (
            <a
              key={href}
              href={href}
              className="rounded-lg px-3 py-2 text-sm font-medium text-fg-muted transition hover:text-fg"
            >
              {label}
            </a>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <ThemeToggle />
          <Link
            href={signedIn ? "/dashboard" : "/login"}
            className="hidden rounded-lg px-3 py-2 text-sm font-semibold text-fg-muted transition hover:text-fg sm:block"
          >
            {signedIn ? "Open dashboard" : "Sign in"}
          </Link>
          <ButtonLink href="/demo" size="sm" className="h-9 px-4">
            Live demo <ArrowRight className="size-4" />
          </ButtonLink>
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="text-fg-muted md:hidden"
            aria-label="Menu"
          >
            <ChevronDown className={cn("size-5 transition", open && "rotate-180")} />
          </button>
        </div>
      </div>
      <AnimatePresence>
        {open && (
          <motion.nav
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden border-t border-line px-5 md:hidden"
          >
            {[...links, ["Sign in", "/login"]].map(([label, href]) => (
              <a
                key={href}
                href={href}
                onClick={() => setOpen(false)}
                className="block py-3 text-sm font-medium text-fg-soft"
              >
                {label}
              </a>
            ))}
          </motion.nav>
        )}
      </AnimatePresence>
    </header>
  );
}

// ---------------------------------------------------------------------------

function FloatingCard({
  className,
  delay,
  icon: Icon,
  tone,
  title,
  body,
}: {
  className: string;
  delay: number;
  icon: LucideIcon;
  tone: string;
  title: string;
  body: string;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20, scale: 0.95 }}
      animate={{ opacity: 1, y: [0, -8, 0], scale: 1 }}
      transition={{
        opacity: { duration: 0.5, delay },
        scale: { duration: 0.5, delay },
        y: { duration: 5, delay: delay + 0.5, repeat: Infinity, ease: "easeInOut" },
      }}
      className={cn(
        "absolute z-20 hidden w-64 rounded-2xl border border-line bg-surface/95 p-3.5 shadow-[var(--shadow-lift)] backdrop-blur md:block",
        className,
      )}
    >
      <div className="flex items-start gap-3">
        <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-xl", tone)}>
          <Icon className="size-4" />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-fg">{title}</p>
          <p className="mt-0.5 text-xs text-fg-muted">{body}</p>
        </div>
      </div>
    </motion.div>
  );
}

/** A live-looking product preview, drawn in HTML so it follows the theme. */
function ProductPreview() {
  const bars = [38, 62, 44, 70, 52, 88, 64, 95, 72, 80, 58, 100];
  const rows = [
    ["Tendai Moyo", "Can you deliver 40 bags of cement tomorrow?", "open"],
    ["Hillside Academy", "Yes, please send the price list.", "interested"],
    ["Farai Ncube", "I'd like a quote for a 5kVA solar kit", "handoff"],
  ];
  return (
    <div className="relative mx-auto mt-16 max-w-6xl px-5">
      <div className="bg-gradient-brand absolute inset-x-20 top-10 -z-10 h-72 rounded-full opacity-25 blur-[100px]" />
      <FloatingCard
        className="-left-2 top-20"
        delay={0.9}
        icon={Target}
        tone="bg-info/10 text-info"
        title="New lead from WhatsApp"
        body="Tendai Moyo · Cement & building materials"
      />
      <FloatingCard
        className="-right-4 top-48"
        delay={1.2}
        icon={ShieldCheck}
        tone="bg-success/10 text-success"
        title="Campaign approved"
        body="4 emails scheduled · sent 08:00–17:00"
      />
      <FloatingCard
        className="-left-6 bottom-16"
        delay={1.5}
        icon={Sparkles}
        tone="bg-brand-soft text-brand-ink"
        title="Interested reply"
        body="Hillside Academy wants a price list"
      />
      <motion.div
        initial={{ opacity: 0, y: 40, rotateX: 12 }}
        animate={{ opacity: 1, y: 0, rotateX: 0 }}
        transition={{ duration: 0.9, delay: 0.3, ease }}
        style={{ transformPerspective: 1600 }}
        className="overflow-hidden rounded-[28px] border border-line bg-surface p-2 shadow-[var(--shadow-lift)] ring-1 ring-black/5"
      >
        <div className="flex items-center gap-1.5 px-3 py-2">
          <span className="size-2.5 rounded-full bg-[#ff5f57]" />
          <span className="size-2.5 rounded-full bg-[#febc2e]" />
          <span className="size-2.5 rounded-full bg-[#28c840]" />
          <span className="mx-auto rounded-lg bg-surface-2 px-10 py-1 text-[11px] text-fg-subtle">
            EzGro BusinessOS · Dashboard
          </span>
        </div>
        <div className="grid grid-cols-[200px_1fr] overflow-hidden rounded-2xl border border-line bg-bg max-md:grid-cols-1">
          <aside className="border-r border-line bg-surface p-4 max-md:hidden">
            <Logo className="scale-90 origin-left" />
            {[
              [BarChart3, "Dashboard", true],
              [MessagesSquare, "Conversations"],
              [Target, "Leads"],
              [Users, "Customers"],
              [Sparkles, "Objectives"],
              [Send, "Campaigns"],
              [Inbox, "Replies"],
            ].map(([Icon, label, active]) => {
              const I = Icon as LucideIcon;
              return (
                <div
                  key={label as string}
                  className={cn(
                    "mt-1.5 flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium first-of-type:mt-6",
                    active ? "bg-brand-soft text-fg" : "text-fg-muted",
                  )}
                >
                  <I className={cn("size-3.5", active && "text-brand-ink")} /> {label as string}
                </div>
              );
            })}
          </aside>
          <div className="space-y-3 p-4 md:p-5">
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {[
                ["Conversations", "1,284", "+18%"],
                ["New leads", "96", "+32%"],
                ["Interested replies", "14", "+6"],
                ["Converted", "27%", "+4 pts"],
              ].map(([label, value, delta], i) => (
                <motion.div
                  key={label}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.6 + i * 0.08 }}
                  className="rounded-xl border border-line bg-surface p-3"
                >
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-fg-subtle">
                    {label}
                  </p>
                  <p className="mt-1 font-display text-xl font-bold text-fg">{value}</p>
                  <p className="text-[10px] font-semibold text-success">{delta} this month</p>
                </motion.div>
              ))}
            </div>
            <div className="grid gap-3 md:grid-cols-5">
              <div className="rounded-xl border border-line bg-surface p-3 md:col-span-3">
                <p className="text-xs font-semibold text-fg">New leads</p>
                <div className="mt-3 flex h-28 items-end gap-1.5">
                  {bars.map((h, i) => (
                    <motion.div
                      key={i}
                      initial={{ height: 0 }}
                      animate={{ height: `${h}%` }}
                      transition={{ duration: 0.7, delay: 0.8 + i * 0.04, ease }}
                      className="bg-gradient-brand flex-1 rounded-md"
                    />
                  ))}
                </div>
              </div>
              <div className="rounded-xl border border-line bg-surface p-3 md:col-span-2">
                <p className="text-xs font-semibold text-fg">WhatsApp inbox</p>
                <ul className="mt-2 space-y-2">
                  {rows.map(([name, text, status]) => (
                    <li key={name} className="flex items-center gap-2">
                      <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-brand-soft text-[10px] font-bold text-brand-ink">
                        {name[0]}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[11px] font-semibold text-fg">
                          {name}
                        </span>
                        <span className="block truncate text-[10px] text-fg-muted">{text}</span>
                      </span>
                      <span
                        className={cn(
                          "rounded-full px-1.5 py-0.5 text-[9px] font-semibold",
                          status === "interested"
                            ? "bg-success/10 text-success"
                            : status === "handoff"
                              ? "bg-brand-soft text-brand-ink"
                              : "bg-info/10 text-info",
                        )}
                      >
                        {status}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
}

function Hero() {
  return (
    <section className="relative overflow-hidden pb-20 pt-32 md:pt-40">
      <div className="bg-grid pointer-events-none absolute inset-0 -z-10 [mask-image:radial-gradient(ellipse_at_top,black_20%,transparent_70%)]" />
      <div className="mx-auto max-w-4xl px-5 text-center">
        <motion.a
          href="#engine"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
          className="inline-flex items-center gap-2 rounded-full border border-line bg-surface py-1 pl-1 pr-3 text-xs font-medium text-fg-muted shadow-[var(--shadow-card)] transition hover:border-brand/40"
        >
          <span className="bg-gradient-brand rounded-full px-2 py-0.5 text-[11px] font-bold text-brand-fg">
            New
          </span>
          The AI Business Engine finds your next customers
          <ArrowRight className="size-3.5" />
        </motion.a>
        <motion.h1
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.1, ease }}
          className="mt-6 text-5xl font-extrabold leading-[1.02] text-fg sm:text-6xl md:text-7xl"
        >
          Sell on WhatsApp.
          <br />
          <span className="text-gradient-brand">Grow on autopilot.</span>
        </motion.h1>
        <motion.p
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.2, ease }}
          className="mx-auto mt-6 max-w-2xl text-lg text-fg-muted md:text-xl"
        >
          EzGro BusinessOS answers your customers on WhatsApp, keeps every lead in one CRM, and runs
          an AI engine that finds, qualifies and pitches new business, with your approval at every
          step.
        </motion.p>
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.3, ease }}
          className="mt-9 flex flex-wrap items-center justify-center gap-3"
        >
          <ButtonLink href="/demo" size="lg">
            <Play className="size-4 fill-current" /> Try the live demo
          </ButtonLink>
          <ButtonLink href="#contact" variant="outline" size="lg">
            Talk to us
          </ButtonLink>
        </motion.div>
        <motion.ul
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.5 }}
          className="mt-7 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-sm text-fg-muted"
        >
          {[
            "No login needed for the demo",
            "Setup and onboarding included",
            "Light and dark mode",
          ].map((item) => (
            <li key={item} className="flex items-center gap-1.5">
              <Check className="size-4 text-success" /> {item}
            </li>
          ))}
        </motion.ul>
      </div>
      <ProductPreview />
    </section>
  );
}

// ---------------------------------------------------------------------------

const FEATURES: Array<{ icon: LucideIcon; title: string; body: string; tone: string }> = [
  {
    icon: MessageCircle,
    title: "WhatsApp inbox",
    body: "Every customer chat in one shared inbox, with handoff to your team when a person is needed.",
    tone: "bg-success/10 text-success",
  },
  {
    icon: Bot,
    title: "Instant auto-replies",
    body: "Prices, opening hours and FAQs answered in seconds, day and night, by rules you control.",
    tone: "bg-info/10 text-info",
  },
  {
    icon: Target,
    title: "Leads & CRM",
    body: "Requests become leads automatically. Track them from new to converted, with full customer history.",
    tone: "bg-brand-soft text-brand-ink",
  },
  {
    icon: Radar,
    title: "AI prospecting",
    body: "Describe who you want to sell to. The engine finds real businesses and reads their websites for evidence.",
    tone: "bg-violet/10 text-violet",
  },
  {
    icon: PenLine,
    title: "Personal pitches",
    body: "Every pitch cites what the prospect's own website says — no invented claims, no spray-and-pray.",
    tone: "bg-warning/10 text-warning",
  },
  {
    icon: BarChart3,
    title: "Campaign results",
    body: "See sent, replied and interested at a glance. Interested replies land in your CRM as leads.",
    tone: "bg-danger/10 text-danger",
  },
];

function Features() {
  return (
    <section id="features" className="scroll-mt-20 py-24">
      <SectionTitle
        eyebrow="Everything in one place"
        title={
          <>
            From first message <span className="text-gradient-brand">to closed deal</span>
          </>
        }
        body="EzGro BusinessOS brings your WhatsApp sales, your customers and your growth engine together, so nothing slips through the cracks."
      />
      <div className="mx-auto mt-14 grid max-w-6xl gap-4 px-5 sm:grid-cols-2 lg:grid-cols-3">
        {FEATURES.map((feature, i) => {
          const Icon = feature.icon;
          return (
            <motion.div
              key={feature.title}
              {...reveal}
              transition={{ ...reveal.transition, delay: i * 0.06 }}
              whileHover={{ y: -4 }}
              className="group relative overflow-hidden rounded-3xl border border-line bg-surface p-6 shadow-[var(--shadow-card)] transition-shadow hover:shadow-[var(--shadow-lift)]"
            >
              <div className="bg-gradient-brand pointer-events-none absolute -right-10 -top-10 size-32 rounded-full opacity-0 blur-3xl transition group-hover:opacity-20" />
              <span
                className={cn("flex size-11 items-center justify-center rounded-2xl", feature.tone)}
              >
                <Icon className="size-5" />
              </span>
              <h3 className="mt-5 text-lg font-semibold text-fg">{feature.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-fg-muted">{feature.body}</p>
            </motion.div>
          );
        })}
      </div>
    </section>
  );
}

const STEPS: Array<{ icon: LucideIcon; title: string; body: string }> = [
  {
    icon: Radar,
    title: "Find",
    body: "Searches the web for businesses that match who you sell to.",
  },
  {
    icon: FileSearch,
    title: "Research",
    body: "Reads each company's own website and keeps the evidence.",
  },
  {
    icon: Target,
    title: "Qualify",
    body: "Scores every prospect against your ideal customer, and explains why.",
  },
  {
    icon: PenLine,
    title: "Pitch",
    body: "Writes a short, specific email that cites what it found.",
  },
  {
    icon: ShieldCheck,
    title: "You approve",
    body: "You see exactly who gets what. Nothing goes out without you.",
  },
  {
    icon: Send,
    title: "Send & learn",
    body: "Sends in business hours, handles opt-outs, and brings replies to you.",
  },
];

function Engine() {
  return (
    <section id="engine" className="relative scroll-mt-20 overflow-hidden py-24">
      <div className="absolute inset-0 -z-10 bg-surface" />
      <div className="bg-gradient-brand absolute left-1/2 top-0 -z-10 h-64 w-[60%] -translate-x-1/2 rounded-full opacity-10 blur-[120px]" />
      <SectionTitle
        eyebrow="AI Business Engine"
        title={
          <>
            Your growth team, <span className="text-gradient-brand">working while you sleep</span>
          </>
        }
        body="Give it one sentence — “Find building contractors in Harare who order by WhatsApp” — and watch six specialist agents do the rest."
      />
      <div className="relative mx-auto mt-16 max-w-6xl px-5">
        <div className="absolute left-[8%] right-[8%] top-7 hidden h-px bg-gradient-to-r from-transparent via-brand/40 to-transparent lg:block" />
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-6">
          {STEPS.map((step, i) => {
            const Icon = step.icon;
            return (
              <motion.div
                key={step.title}
                {...reveal}
                transition={{ ...reveal.transition, delay: i * 0.08 }}
                className="relative text-center"
              >
                <span
                  className={cn(
                    "relative mx-auto flex size-14 items-center justify-center rounded-2xl border shadow-[var(--shadow-card)]",
                    step.title === "You approve"
                      ? "bg-gradient-brand border-transparent text-brand-fg shadow-[var(--shadow-glow)]"
                      : "border-line bg-bg text-brand-ink",
                  )}
                >
                  <Icon className="size-6" />
                  <span className="absolute -right-2 -top-2 flex size-6 items-center justify-center rounded-full border border-line bg-surface text-[11px] font-bold text-fg-muted">
                    {i + 1}
                  </span>
                </span>
                <h3 className="mt-4 font-semibold text-fg">{step.title}</h3>
                <p className="mt-1 text-sm text-fg-muted">{step.body}</p>
              </motion.div>
            );
          })}
        </div>
        <motion.div {...reveal} className="mt-14 flex justify-center">
          <ButtonLink href="/demo" size="lg">
            See it run in the demo <ArrowRight className="size-4" />
          </ButtonLink>
        </motion.div>
      </div>
    </section>
  );
}

function Trust() {
  const points = [
    [
      "Approval before anything is sent",
      "Campaigns are locked to the exact emails you approved. Change a word and it needs a new approval.",
    ],
    [
      "Opt-outs honoured instantly",
      "Every email carries your details and a one-click unsubscribe. Opt-outs and bounces are never contacted again.",
    ],
    [
      "Evidence, not guesswork",
      "Pitches only cite what a prospect publishes on its own website, and every claim links to its source.",
    ],
    [
      "Your data stays yours",
      "Each business's data is isolated at the database level, and every action is written to an audit log.",
    ],
  ];
  return (
    <section id="trust" className="scroll-mt-20 py-24">
      <div className="mx-auto grid max-w-6xl items-center gap-12 px-5 lg:grid-cols-2">
        <motion.div {...reveal}>
          <span className="inline-flex items-center gap-2 rounded-full border border-brand/25 bg-brand-soft px-3 py-1 text-xs font-semibold text-brand-ink">
            <ShieldCheck className="size-3.5" /> Controlled autonomy
          </span>
          <h2 className="mt-4 text-3xl font-bold text-fg md:text-5xl">
            AI that works for you, <span className="text-gradient-brand">never around you.</span>
          </h2>
          <p className="mt-4 text-lg text-fg-muted">
            Automation should save you time without putting your reputation at risk. EzGro keeps a
            person in charge of every decision that reaches the outside world.
          </p>
        </motion.div>
        <div className="grid gap-4 sm:grid-cols-2">
          {points.map(([title, body], i) => (
            <motion.div
              key={title}
              {...reveal}
              transition={{ ...reveal.transition, delay: i * 0.08 }}
              className="rounded-3xl border border-line bg-surface p-6 shadow-[var(--shadow-card)]"
            >
              <span className="flex size-8 items-center justify-center rounded-full bg-success/10 text-success">
                <Check className="size-4" />
              </span>
              <h3 className="mt-4 font-semibold text-fg">{title}</h3>
              <p className="mt-1.5 text-sm text-fg-muted">{body}</p>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}

const ONBOARDING_STEPS: { icon: LucideIcon; title: string; body: string }[] = [
  {
    icon: MessageCircle,
    title: "Tell us about your business",
    body: "A short call about what you sell, who you sell to and how customers reach you today.",
  },
  {
    icon: Workflow,
    title: "We set everything up",
    body: "We connect your WhatsApp Business number, load your services and switch on replies for your most common questions.",
  },
  {
    icon: Users,
    title: "Your team gets its logins",
    body: "Owners get an invite, set a password and take a two-minute guided tour of the platform.",
  },
  {
    icon: Radar,
    title: "Grow with the AI engine",
    body: "Describe your ideal customer. The engine finds and pitches them, and nothing goes out until you approve it.",
  },
];

function HowItWorks() {
  return (
    <section id="how-it-works" className="scroll-mt-20 py-24">
      <SectionTitle
        eyebrow="How it works"
        title="Live in days, not months"
        body="We set EzGro BusinessOS up with you, so you can focus on selling instead of configuring software."
      />
      <div className="mx-auto mt-14 grid max-w-6xl gap-5 px-5 md:grid-cols-2 lg:grid-cols-4">
        {ONBOARDING_STEPS.map((step, i) => {
          const Icon = step.icon;
          return (
            <motion.div
              key={step.title}
              {...reveal}
              transition={{ ...reveal.transition, delay: i * 0.08 }}
              className="relative rounded-3xl border border-line bg-surface p-6 shadow-[var(--shadow-card)]"
            >
              <span className="flex items-center justify-between">
                <span className="bg-gradient-brand flex size-11 items-center justify-center rounded-2xl text-brand-fg shadow-[var(--shadow-glow)]">
                  <Icon className="size-5" />
                </span>
                <span className="font-display text-3xl font-extrabold text-fg-subtle/30">
                  0{i + 1}
                </span>
              </span>
              <h3 className="mt-5 font-semibold text-fg">{step.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-fg-muted">{step.body}</p>
            </motion.div>
          );
        })}
      </div>
    </section>
  );
}

type Plan = {
  name: string;
  tagline: string;
  features: string[];
  highlighted?: boolean;
};

// Placeholder plans: names, limits and prices are not final and will be set at public launch.
const PLANS: Plan[] = [
  {
    name: "Starter",
    tagline: "For a single business getting organised on WhatsApp.",
    features: [
      "1 WhatsApp Business number",
      "Shared inbox, customers and leads",
      "Managed automation for common questions",
      "Up to 3 team members",
      "Email support",
    ],
  },
  {
    name: "Growth",
    tagline: "For businesses ready to find new customers with AI.",
    highlighted: true,
    features: [
      "Everything in Starter",
      "AI Business Engine: prospecting and pitches",
      "Approved email campaigns with tracking",
      "Up to 10 team members",
      "Priority support",
    ],
  },
  {
    name: "Scale",
    tagline: "For multi-branch businesses and larger teams.",
    features: [
      "Everything in Growth",
      "Multiple WhatsApp numbers and branches",
      "Custom automation and integrations",
      "Unlimited team members",
      "Dedicated success manager",
    ],
  },
];

function Pricing() {
  return (
    <section id="pricing" className="scroll-mt-20 py-24">
      <SectionTitle
        eyebrow="Pricing"
        title="Simple plans, coming soon"
        body="EzGro BusinessOS is in early access. We're running it on our own business first, and we'll publish plans and prices at public launch."
      />
      <motion.div
        {...reveal}
        className="mx-auto mt-8 flex max-w-xl items-center justify-center gap-2 rounded-full border border-warning/30 bg-warning/10 px-4 py-2 text-center text-xs font-semibold text-warning"
      >
        <Sparkles className="size-3.5 shrink-0" /> Placeholder plans. Features and prices are not
        final.
      </motion.div>
      <div className="mx-auto mt-10 grid max-w-6xl gap-5 px-5 lg:grid-cols-3">
        {PLANS.map((plan, i) => (
          <motion.div
            key={plan.name}
            {...reveal}
            transition={{ ...reveal.transition, delay: i * 0.08 }}
            className={cn(
              "relative flex flex-col rounded-3xl border p-7",
              plan.highlighted
                ? "border-brand/40 bg-surface shadow-[var(--shadow-lift)] ring-4 ring-brand/10"
                : "border-line bg-surface shadow-[var(--shadow-card)]",
            )}
          >
            {plan.highlighted && (
              <span className="bg-gradient-brand absolute -top-3 left-7 rounded-full px-3 py-1 text-xs font-bold text-brand-fg">
                Most popular
              </span>
            )}
            <h3 className="text-lg font-bold text-fg">{plan.name}</h3>
            <p className="mt-1 min-h-10 text-sm text-fg-muted">{plan.tagline}</p>
            <div className="mt-6 flex items-baseline gap-1.5">
              <span className="font-display text-4xl font-extrabold text-fg">$&mdash;</span>
              <span className="text-sm text-fg-muted">/ month</span>
            </div>
            <p className="mt-1 text-xs font-medium text-fg-subtle">Price announced at launch</p>
            <ul className="mt-6 flex-1 space-y-3">
              {plan.features.map((feature) => (
                <li key={feature} className="flex gap-2.5 text-sm text-fg-soft">
                  <Check className="mt-0.5 size-4 shrink-0 text-success" /> {feature}
                </li>
              ))}
            </ul>
            <a
              href={WHATSAPP}
              target="_blank"
              rel="noreferrer"
              className={cn(
                "mt-8 inline-flex h-11 items-center justify-center gap-2 rounded-xl text-sm font-semibold transition",
                plan.highlighted
                  ? "bg-brand text-brand-fg shadow-[var(--shadow-glow)] hover:bg-brand-hover"
                  : "border border-line-strong text-fg hover:bg-surface-2",
              )}
            >
              Join early access <ArrowRight className="size-4" />
            </a>
          </motion.div>
        ))}
      </div>
      <p className="mx-auto mt-8 max-w-2xl px-5 text-center text-sm text-fg-muted">
        Setup and onboarding are included during early access. Need something specific?{" "}
        <a href="#contact" className="font-semibold text-brand-ink hover:underline">
          Talk to us
        </a>
        .
      </p>
    </section>
  );
}

const FAQS: [string, React.ReactNode][] = [
  [
    "Do I need a WhatsApp Business account?",
    "Yes. EzGro BusinessOS connects to the WhatsApp Business Platform through Meta, and our team sets up your number as part of onboarding.",
  ],
  [
    "Will the AI send emails without asking me?",
    "No. The engine proposes a campaign and shows you every email. Nothing is sent until an owner or admin approves it, and you can pause at any time.",
  ],
  [
    "Where do prospects come from?",
    "Public business listings and each company's own website. The engine respects robots.txt, keeps evidence for what it finds, and only uses business contact details.",
  ],
  [
    "Can I try it before talking to sales?",
    "Yes. The live demo runs the real product on sample data, with no account or credit card needed.",
  ],
  [
    "How much does it cost?",
    "We're in early access and running EzGro BusinessOS on our own business first. Plans and prices will be published at public launch. Join early access and we'll be in touch.",
  ],
  [
    "Who makes EzGro BusinessOS?",
    <>
      EzGro BusinessOS is a product of <CompanyLink className="font-semibold text-brand-ink" />.
    </>,
  ],
];

function Faq() {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <section id="faq" className="scroll-mt-20 py-24">
      <SectionTitle eyebrow="Questions" title="Frequently asked" />
      <div className="mx-auto mt-12 max-w-3xl space-y-3 px-5">
        {FAQS.map(([question, answer], i) => (
          <motion.div
            key={question}
            {...reveal}
            transition={{ ...reveal.transition, delay: i * 0.05 }}
            className="overflow-hidden rounded-2xl border border-line bg-surface"
          >
            <button
              type="button"
              onClick={() => setOpen(open === i ? null : i)}
              className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left font-semibold text-fg"
            >
              {question}
              <ChevronDown
                className={cn(
                  "size-5 shrink-0 text-fg-subtle transition",
                  open === i && "rotate-180 text-brand-ink",
                )}
              />
            </button>
            <AnimatePresence initial={false}>
              {open === i && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.25 }}
                >
                  <p className="px-5 pb-5 text-sm leading-relaxed text-fg-muted">{answer}</p>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        ))}
      </div>
    </section>
  );
}

function Contact() {
  return (
    <section id="contact" className="scroll-mt-20 px-5 pb-24">
      <motion.div
        {...reveal}
        className="relative mx-auto max-w-6xl overflow-hidden rounded-[32px] bg-[#120b05] px-6 py-16 text-center md:px-16 md:py-20"
      >
        <div className="bg-gradient-brand absolute -left-20 -top-20 size-80 rounded-full opacity-40 blur-[100px]" />
        <div className="bg-gradient-brand absolute -bottom-24 -right-16 size-80 rounded-full opacity-30 blur-[100px]" />
        <div className="bg-grid absolute inset-0 opacity-[0.07] [mask-image:radial-gradient(ellipse,black,transparent_75%)]" />
        <div className="relative">
          <h2 className="mx-auto max-w-3xl text-3xl font-bold text-white md:text-5xl">
            Ready to turn WhatsApp into your best sales channel?
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-lg text-white/70">
            Try the demo now, or talk to us about early access for your business.
          </p>
          <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
            <ButtonLink href="/demo" size="lg">
              <Play className="size-4 fill-current" /> Open the live demo
            </ButtonLink>
            <a
              href={WHATSAPP}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-12 items-center gap-2 rounded-xl border border-white/20 px-6 text-[15px] font-semibold text-white transition hover:bg-white/10"
            >
              <MessageCircle className="size-4" /> WhatsApp us
            </a>
            <a
              href={PHONE}
              className="inline-flex h-12 items-center gap-2 rounded-xl border border-white/20 px-6 text-[15px] font-semibold text-white transition hover:bg-white/10"
            >
              <Phone className="size-4" /> Call {PHONE_LABEL}
            </a>
            <a
              href={EMAIL}
              className="inline-flex h-12 items-center gap-2 rounded-xl border border-white/20 px-6 text-[15px] font-semibold text-white transition hover:bg-white/10"
            >
              <Mail className="size-4" /> info@camluk.co.zw
            </a>
          </div>
        </div>
      </motion.div>
    </section>
  );
}

function Footer() {
  return (
    <footer className="border-t border-line py-10">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-6 px-5">
        <div>
          <Logo />
          <p className="mt-3 max-w-xs text-sm text-fg-muted">
            WhatsApp sales, CRM and AI growth for growing businesses.
          </p>
          <p className="mt-2 text-xs font-semibold text-fg-subtle">
            A product of <CompanyLink />
          </p>
        </div>
        <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-fg-muted">
          <a href="#features" className="hover:text-fg">
            Features
          </a>
          <a href="#engine" className="hover:text-fg">
            AI engine
          </a>
          <a href="#pricing" className="hover:text-fg">
            Pricing
          </a>
          <Link href="/demo" className="hover:text-fg">
            Live demo
          </Link>
          <Link href="/login" className="hover:text-fg">
            Sign in
          </Link>
          <a href={WHATSAPP} target="_blank" rel="noreferrer" className="hover:text-fg">
            WhatsApp
          </a>
          <a href={PHONE} className="hover:text-fg">
            {PHONE_LABEL}
          </a>
          <a href={COMPANY_URL} target="_blank" rel="noopener" className="hover:text-fg">
            camluk.co.zw
          </a>
        </div>
        <p className="w-full text-xs text-fg-subtle">
          © {new Date().getFullYear()} <CompanyLink />. EzGro BusinessOS is a product of{" "}
          <CompanyLink />. All rights reserved.
        </p>
      </div>
    </footer>
  );
}

export default function LandingPage() {
  return (
    <div className="min-h-screen overflow-x-hidden bg-bg">
      <Nav />
      <main>
        <Hero />
        <div className="border-y border-line bg-surface/60 py-6">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-x-10 gap-y-3 px-5 text-sm font-semibold text-fg-subtle">
            <span className="text-xs uppercase tracking-[0.16em]">Made for</span>
            {[
              [Workflow, "Hardware & building"],
              [MessagesSquare, "Retail & food"],
              [Users, "Schools & clinics"],
              [Send, "Logistics"],
              [Sparkles, "Professional services"],
            ].map(([Icon, label]) => {
              const I = Icon as LucideIcon;
              return (
                <span key={label as string} className="flex items-center gap-2">
                  <I className="size-4" /> {label as string}
                </span>
              );
            })}
          </div>
        </div>
        <Features />
        <Engine />
        <HowItWorks />
        <Trust />
        <Pricing />
        <Faq />
        <Contact />
      </main>
      <Footer />
    </div>
  );
}
