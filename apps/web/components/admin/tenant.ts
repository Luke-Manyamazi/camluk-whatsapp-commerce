import type { Tone } from "@/components/ui/badge";

export type TenantStatus = "active" | "suspended" | "archived";

export interface TenantSummary {
  id: string;
  name: string;
  slug: string;
  status: TenantStatus | string;
  created_at: string;
  members: number;
  customers: number;
  leads: number;
  conversations: number;
  services: number;
}

export const STATUS_TONE: Record<string, Tone> = {
  active: "success",
  suspended: "warning",
  archived: "neutral",
};

export function formatDay(value: string) {
  return new Date(value).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

/** A stable accent per tenant so avatars are recognisable at a glance. */
export function tenantHue(name: string) {
  const palette = [
    "from-orange-400 to-rose-500",
    "from-amber-400 to-orange-500",
    "from-emerald-400 to-teal-500",
    "from-sky-400 to-indigo-500",
    "from-violet-400 to-fuchsia-500",
    "from-rose-400 to-pink-500",
  ];
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return palette[hash % palette.length];
}

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase())
    .join("");
}
