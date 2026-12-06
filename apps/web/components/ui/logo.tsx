import { cn } from "@/lib/cn";

/** Camluk logomark: a "C" ring with a spark, on the brand gradient. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "bg-gradient-brand inline-flex size-9 shrink-0 items-center justify-center rounded-xl shadow-[var(--shadow-glow)]",
        className,
      )}
      aria-hidden
    >
      <svg viewBox="0 0 24 24" className="size-5" fill="none">
        <path
          d="M17.5 7.2A7 7 0 1 0 17.5 16.8"
          stroke="#1c0e03"
          strokeWidth="2.6"
          strokeLinecap="round"
        />
        <circle cx="17.6" cy="12" r="2.1" fill="#1c0e03" />
      </svg>
    </span>
  );
}

export function Logo({ className, subtitle }: { className?: string; subtitle?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark />
      <span className="leading-tight">
        <span className="block font-display text-[17px] font-bold tracking-tight text-fg">
          Camluk
        </span>
        {subtitle && <span className="block text-[11px] text-fg-subtle">{subtitle}</span>}
      </span>
    </span>
  );
}
