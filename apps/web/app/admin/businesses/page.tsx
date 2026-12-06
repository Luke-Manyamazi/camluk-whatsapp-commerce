"use client";

import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { errorMessage } from "@/lib/query";
import BusinessTable from "@/components/admin/business-table";
import type { TenantSummary } from "@/components/admin/tenant";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";

export default function BusinessesPage() {
  const query = useQuery({
    queryKey: ["platform", "businesses"],
    queryFn: async () =>
      (await apiFetch<{ businesses: TenantSummary[] }>("/api/platform/businesses")).businesses ??
      [],
  });
  return (
    <div className="space-y-6 p-4 md:p-8">
      <PageHeader
        eyebrow="Platform"
        title="Businesses"
        description="Every tenant on the Camluk platform. Search, filter and open one to manage it."
        actions={
          <ButtonLink href="/admin/businesses/new">
            <Plus className="size-4" /> Create business
          </ButtonLink>
        }
      />
      {query.isError ? (
        <Card className="p-5 text-sm text-danger">
          {errorMessage(query.error, "Unable to load businesses.")}
        </Card>
      ) : query.isPending ? (
        <Skeleton className="h-96 rounded-2xl" />
      ) : (
        <BusinessTable businesses={query.data} />
      )}
    </div>
  );
}
