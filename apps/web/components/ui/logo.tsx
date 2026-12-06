import Image from "next/image";
import { cn } from "@/lib/cn";

export const PRODUCT_NAME = "EzGro BusinessOS";
export const COMPANY_NAME = "Camluk Technologies";
export const COMPANY_URL = "https://camluk.co.zw";

/** "Camluk Technologies", linked to the company website. */
export function CompanyLink({ className }: { className?: string }) {
  return (
    <a
      href={COMPANY_URL}
      target="_blank"
      rel="noopener"
      className={cn("underline-offset-2 hover:underline", className)}
    >
      {COMPANY_NAME}
    </a>
  );
}

/**
 * EzGro logomark: an "E" whose bars step up in length like a growth chart, on the brand
 * gradient.
 */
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
        <path d="M6.5 5v14" stroke="#1c0e03" strokeWidth="2.6" strokeLinecap="round" />
        <path d="M6.5 18.6h5" stroke="#1c0e03" strokeWidth="2.6" strokeLinecap="round" />
        <path d="M6.5 12h8" stroke="#1c0e03" strokeWidth="2.6" strokeLinecap="round" />
        <path d="M6.5 5.4h11" stroke="#1c0e03" strokeWidth="2.6" strokeLinecap="round" />
        <circle cx="19.2" cy="5.4" r="1.6" fill="#1c0e03" />
      </svg>
    </span>
  );
}

/** Wordmark: "EzGro BusinessOS", with an optional line underneath (e.g. the app area). */
export function Logo({
  className,
  subtitle,
  inverted = false,
}: {
  className?: string;
  subtitle?: string;
  inverted?: boolean;
}) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark />
      <span className="leading-tight">
        <span
          className={cn(
            "block whitespace-nowrap font-display text-[17px] font-bold tracking-tight",
            inverted ? "text-white" : "text-fg",
          )}
        >
          EzGro{" "}
          <span className={cn("font-semibold", inverted ? "text-white/60" : "text-fg-muted")}>
            BusinessOS
          </span>
        </span>
        {subtitle && (
          <span className={cn("block text-[11px]", inverted ? "text-white/50" : "text-fg-subtle")}>
            {subtitle}
          </span>
        )}
      </span>
    </span>
  );
}

/**
 * "A product of Camluk Technologies" with the Camluk logo, linked to the company website.
 * Used wherever EzGro BusinessOS credits its maker.
 */
export function CompanyBadge({
  className,
  inverted = false,
  size = "sm",
  label = "A product of",
}: {
  className?: string;
  inverted?: boolean;
  size?: "xs" | "sm";
  label?: string;
}) {
  const px = size === "xs" ? 20 : 28;
  return (
    <a
      href={COMPANY_URL}
      target="_blank"
      rel="noopener"
      className={cn(
        "group inline-flex items-center gap-2 transition",
        inverted ? "text-white/55 hover:text-white" : "text-fg-subtle hover:text-fg",
        className,
      )}
    >
      <Image
        src="/brand/camluk-logo-96.webp"
        alt="Camluk Technologies logo"
        width={px}
        height={px}
        className={cn(
          "shrink-0 rounded-md shadow-sm ring-1",
          inverted ? "ring-white/15" : "ring-line",
        )}
      />
      <span className={size === "xs" ? "text-[11px]" : "text-xs"}>
        {label}{" "}
        <span
          className={cn(
            "font-semibold underline-offset-2 group-hover:underline",
            inverted ? "text-white/80" : "text-fg-muted",
          )}
        >
          {COMPANY_NAME}
        </span>
      </span>
    </a>
  );
}
