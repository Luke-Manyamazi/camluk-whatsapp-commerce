import type { LucideIcon } from "lucide-react";

export type HelpArticle = {
  id: string;
  title: string;
  /** One or two sentences: what this is and why it matters. */
  summary: string;
  /** Numbered how-to steps, written as instructions. */
  steps?: string[];
  /** Short notes shown after the steps. */
  tips?: string[];
  /** Where to do it in the app. */
  link?: { href: string; label: string };
};

export type HelpSection = {
  id: string;
  title: string;
  icon: LucideIcon;
  intro: string;
  articles: HelpArticle[];
};

export type HelpGuide = {
  title: string;
  description: string;
  sections: HelpSection[];
};
