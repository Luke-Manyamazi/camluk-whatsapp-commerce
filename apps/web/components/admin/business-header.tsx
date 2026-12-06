"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { motion } from "motion/react";
import { ArrowLeft } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { cn } from "@/lib/cn";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { STATUS_TONE, formatDay } from "./tenant";
import { TenantAvatar } from "./tenant-avatar";

type HeaderBusiness = {
  id: string;
  name: string;
  slug: string;
  industry?: string | null;
  city?: string | null;
  status: string;
  created_at: string;
};

/** Tenant title, status and section tabs shared by every business page in the platform. */
export default function BusinessHeader({ id, actions }: { id: string; actions?: React.ReactNode }) {
  const pathname = usePathname();
  const query = useQuery({
    queryKey: ["platform", "business", id],
    queryFn: async () =>
      (await apiFetch<{ business: HeaderBusiness }>(`/api/platform/businesses/${id}`)).business,
  });
  const base = `/admin/businesses/${id}`;
  const tabs = [
    { label: "Overview", href: base },
    { label: "Configuration", href: `${base}/configuration` },
    { label: "Onboarding", href: `${base}/onboarding` },
  ];
  const business = query.data;
  return (
    <div className="space-y-5">
      <Link
        href="/admin/businesses"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-fg-muted hover:text-fg"
      >
        <ArrowLeft className="size-3.5" /> All businesses
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-4">
        {business ? (
          <div className="flex items-center gap-4">
            <TenantAvatar name={business.name} className="size-14 rounded-2xl text-lg" />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-bold text-fg md:text-[28px]">{business.name}</h1>
                <Badge tone={STATUS_TONE[business.status] ?? "neutral"} dot className="capitalize">
                  {business.status}
                </Badge>
              </div>
              <p className="mt-1 text-sm text-fg-muted">
                {[
                  `/${business.slug}`,
                  business.industry,
                  business.city,
                  `Created ${formatDay(business.created_at)}`,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </div>
          </div>
        ) : (
          <Skeleton className="h-14 w-72" />
        )}
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
      <nav className="flex gap-1 border-b border-line">
        {tabs.map((tab) => {
          const active = pathname === tab.href;
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={cn(
                "relative px-4 pb-3 pt-1 text-sm font-semibold transition",
                active ? "text-fg" : "text-fg-muted hover:text-fg",
              )}
            >
              {tab.label}
              {active && (
                <motion.span
                  layoutId="business-tab"
                  className="bg-gradient-brand absolute inset-x-2 -bottom-px h-0.5 rounded-full"
                />
              )}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
