"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { motion } from "motion/react";
import { ArrowRight, Compass, Lightbulb, Search, X } from "lucide-react";
import { useTour } from "@/components/tour/tour";
import type { HelpArticle, HelpGuide } from "@/lib/help/types";
import { cn } from "@/lib/cn";

function matches(article: HelpArticle, sectionTitle: string, query: string) {
  if (!query) return true;
  const haystack = [
    sectionTitle,
    article.title,
    article.summary,
    ...(article.steps ?? []),
    ...(article.tips ?? []),
  ]
    .join(" ")
    .toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => haystack.includes(word));
}

function Article({ article }: { article: HelpArticle }) {
  return (
    <article
      id={article.id}
      className="scroll-mt-24 rounded-2xl border border-line bg-surface p-5 shadow-[var(--shadow-card)] transition hover:border-line-strong"
    >
      <h3 className="text-base font-semibold text-fg">{article.title}</h3>
      <p className="mt-1 text-sm leading-relaxed text-fg-muted">{article.summary}</p>
      {article.steps && article.steps.length > 0 && (
        <ol className="mt-4 space-y-2.5">
          {article.steps.map((step, i) => (
            <li key={i} className="flex gap-3 text-sm leading-relaxed text-fg">
              <span className="grid size-6 shrink-0 place-items-center rounded-full bg-brand-soft text-xs font-bold text-brand-ink">
                {i + 1}
              </span>
              <span className="pt-0.5">{step}</span>
            </li>
          ))}
        </ol>
      )}
      {article.tips && article.tips.length > 0 && (
        <div className="mt-4 space-y-1.5 rounded-xl bg-surface-2/70 p-3">
          {article.tips.map((tip, i) => (
            <p key={i} className="flex gap-2 text-xs leading-relaxed text-fg-muted">
              <Lightbulb className="mt-0.5 size-3.5 shrink-0 text-warning" /> {tip}
            </p>
          ))}
        </div>
      )}
      {article.link && (
        <Link
          href={article.link.href}
          className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-brand-ink hover:underline"
        >
          {article.link.label} <ArrowRight className="size-3.5" />
        </Link>
      )}
    </article>
  );
}

/** A searchable how-to guide with a section index and a button to replay the tour. */
export default function HelpCenter({ guide, eyebrow }: { guide: HelpGuide; eyebrow: string }) {
  const { start } = useTour();
  const [query, setQuery] = useState("");
  const q = query.trim();
  const sections = useMemo(
    () =>
      guide.sections
        .map((section) => ({
          ...section,
          articles: section.articles.filter((a) => matches(a, section.title, q)),
        }))
        .filter((section) => section.articles.length > 0),
    [guide, q],
  );
  const total = sections.reduce((n, s) => n + s.articles.length, 0);

  return (
    <div className="space-y-8 p-4 md:p-8">
      <section className="relative overflow-hidden rounded-[var(--radius-card)] bg-[#120b05] px-6 py-10 text-white md:px-10">
        <div className="bg-gradient-brand absolute -right-24 -top-24 size-72 rounded-full opacity-30 blur-[90px]" />
        <div className="bg-grid absolute inset-0 opacity-[0.06]" />
        <div className="relative max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#ff9a3d]">
            {eyebrow}
          </p>
          <h1 className="mt-2 text-3xl font-bold md:text-4xl">{guide.title}</h1>
          <p className="mt-2 text-white/70">{guide.description}</p>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <label className="relative flex-1">
              <Search className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-white/50" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search the guide, e.g. approve campaign"
                aria-label="Search the guide"
                className="h-12 w-full rounded-xl border border-white/15 bg-white/10 pl-11 pr-10 text-sm text-white outline-none backdrop-blur placeholder:text-white/45 focus:border-[#ff9a3d] focus:ring-4 focus:ring-[#ff7a1a]/20"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  aria-label="Clear search"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-white/60 hover:text-white"
                >
                  <X className="size-4" />
                </button>
              )}
            </label>
            <button
              type="button"
              onClick={start}
              className="flex h-12 items-center justify-center gap-2 rounded-xl bg-white px-5 text-sm font-semibold text-[#120b05] transition hover:bg-white/90"
            >
              <Compass className="size-4" /> Take the tour
            </button>
          </div>
        </div>
      </section>

      <div className="grid gap-8 lg:grid-cols-[230px_1fr]">
        <nav aria-label="Guide sections" className="hidden lg:block">
          <ul className="sticky top-24 space-y-1">
            {guide.sections.map((section) => {
              const Icon = section.icon;
              const visible = sections.some((s) => s.id === section.id);
              return (
                <li key={section.id}>
                  <a
                    href={`#section-${section.id}`}
                    className={cn(
                      "flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm transition",
                      visible
                        ? "text-fg-muted hover:bg-surface-2 hover:text-fg"
                        : "pointer-events-none text-fg-subtle/50",
                    )}
                  >
                    <Icon className="size-4 shrink-0" /> {section.title}
                  </a>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="min-w-0 space-y-10">
          {q && (
            <p className="text-sm text-fg-muted">
              {total === 0
                ? `Nothing matches “${q}”. Try fewer or different words.`
                : `${total} result${total === 1 ? "" : "s"} for “${q}”`}
            </p>
          )}
          {sections.map((section, i) => {
            const Icon = section.icon;
            return (
              <motion.section
                key={section.id}
                id={`section-${section.id}`}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: Math.min(i * 0.04, 0.3) }}
                className="scroll-mt-24"
              >
                <div className="mb-4 flex items-start gap-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand-ink">
                    <Icon className="size-5" />
                  </span>
                  <div>
                    <h2 className="text-xl font-semibold text-fg">{section.title}</h2>
                    <p className="text-sm text-fg-muted">{section.intro}</p>
                  </div>
                </div>
                <div className="grid gap-4 xl:grid-cols-2">
                  {section.articles.map((article) => (
                    <Article key={article.id} article={article} />
                  ))}
                </div>
              </motion.section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
