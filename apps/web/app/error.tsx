"use client";

import { useEffect } from "react";
import { RotateCw } from "lucide-react";
import StatusPage from "@/components/system/status-page";

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  const digest =
    error instanceof Error && "digest" in error
      ? (error as Error & { digest?: string }).digest
      : null;

  return (
    <StatusPage
      code="Oops"
      title="Something went wrong"
      message={`This page hit an unexpected problem. Your data is safe. Try again, or head back to safety.${digest ? ` (Reference: ${digest})` : ""}`}
      actions={
        <button
          type="button"
          onClick={() => retry()}
          className="inline-flex h-11 items-center gap-2 rounded-xl border border-brand/40 bg-brand-soft px-5 text-sm font-semibold text-brand-ink transition hover:bg-brand-soft/70"
        >
          <RotateCw className="size-4" /> Try again
        </button>
      }
    />
  );
}
