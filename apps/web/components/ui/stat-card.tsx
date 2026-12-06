"use client";

import type { LucideIcon } from "lucide-react";
import { motion } from "motion/react";
import { cn } from "@/lib/cn";
import { Sparkline } from "./sparkline";

const accents = {
  brand: { chip: "bg-brand-soft text-brand-ink", color: "var(--brand)" },
  success: { chip: "bg-success/10 text-success", color: "var(--success)" },
  info: { chip: "bg-info/10 text-info", color: "var(--info)" },
  violet: { chip: "bg-violet/10 text-violet", color: "var(--violet)" },
  warning: { chip: "bg-warning/10 text-warning", color: "var(--warning)" },
} as const;

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  accent = "brand",
  trend,
  index = 0,
}: {
  label: string;
  value: string | number;
  hint?: string;
  icon: LucideIcon;
  accent?: keyof typeof accents;
  trend?: number[];
  index?: number;
}) {
  const style = accents[accent];
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: index * 0.06, ease: [0.22, 1, 0.36, 1] }}
      whileHover={{ y: -2 }}
      className="group relative overflow-hidden rounded-[var(--radius-card)] border border-line bg-surface p-5 shadow-[var(--shadow-card)] transition-shadow hover:shadow-[var(--shadow-lift)]"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-fg-subtle">{label}</p>
          <p className="mt-2 font-display text-3xl font-bold tracking-tight text-fg">{value}</p>
          {hint && <p className="mt-1 text-xs text-fg-muted">{hint}</p>}
        </div>
        <span className={cn("flex size-10 items-center justify-center rounded-xl", style.chip)}>
          <Icon className="size-5" strokeWidth={2} />
        </span>
      </div>
      {trend && trend.length > 1 && (
        <Sparkline
          values={trend}
          color={style.color}
          className="-mx-1 mt-3 h-10 w-[calc(100%+0.5rem)]"
        />
      )}
    </motion.div>
  );
}
