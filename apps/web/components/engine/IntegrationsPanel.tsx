"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";
import { formatDateTime } from "@/lib/engine";
import { errorMessage } from "@/lib/query";
import StatusBadge from "./StatusBadge";

interface Execution {
  id: string;
  workflow_key: string;
  status: string;
  attempt: number;
  error: string | null;
  created_at: string;
  finished_at: string | null;
}

interface IntegrationsStatus {
  businessId: string;
  configured: boolean;
  outreachFrom: string | null;
  workflows: Array<{ key: string; name: string; description: string; n8n_path: string }>;
  executions: Execution[];
}

const WORKFLOW_LABELS: Record<string, string> = {
  echo: "Round-trip check",
  send_email: "Send email",
};

/** n8n connection status, round-trip tests and recent runs (owners and admins can test). */
export default function IntegrationsPanel({ canTest }: { canTest: boolean }) {
  const queryClient = useQueryClient();
  const status = useQuery({
    queryKey: ["engine", "integrations"],
    queryFn: () => apiFetch<IntegrationsStatus>("/api/engine/integrations/n8n"),
    refetchInterval: (query) =>
      query.state.data?.executions.some((e) => e.status === "pending" || e.status === "triggered")
        ? 3000
        : false,
  });
  const run = useMutation({
    mutationFn: (path: "test" | "test-email") =>
      apiFetch(`/api/engine/integrations/n8n/${path}`, { method: "POST", body: "{}" }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["engine", "integrations"] }),
  });

  return (
    <section className="max-w-3xl space-y-4 rounded-xl border border-slate-800 bg-slate-900 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold">Integrations · n8n</h2>
          <p className="mt-1 text-sm text-slate-400">
            Email is sent through n8n, which holds the email provider credentials. Every run is
            signed both ways and tracked here.
          </p>
        </div>
        {status.data && (
          <StatusBadge status={status.data.configured ? "connected" : "not_configured"} />
        )}
      </div>

      {status.isPending ? (
        <p className="text-sm text-slate-400">Loading…</p>
      ) : status.isError ? (
        <p className="text-sm text-red-300">
          {errorMessage(status.error, "Unable to load integrations.")}
        </p>
      ) : (
        <>
          {!status.data.configured && (
            <p className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-sm text-amber-200">
              Not connected. Set N8N_WEBHOOK_BASE_URL, N8N_SIGNING_SECRET and N8N_CALLBACK_SECRET on
              the API service, and import the workflows from n8n/workflows in the repository.
            </p>
          )}
          <p className="text-sm text-slate-400">
            Business ID for n8n:{" "}
            <code className="rounded bg-slate-950 px-1.5 py-0.5 text-slate-200">
              {status.data.businessId}
            </code>
          </p>
          <p className="text-sm text-slate-400">
            Sending address:{" "}
            <span className="text-slate-200">
              {status.data.outreachFrom ?? "not set (OUTREACH_FROM)"}
            </span>
          </p>

          {canTest && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!status.data.configured || run.isPending}
                onClick={() => run.mutate("test")}
                className="rounded-lg border border-slate-700 px-3 py-2 text-sm hover:bg-slate-800 disabled:opacity-50"
              >
                Run round-trip check
              </button>
              <button
                type="button"
                disabled={!status.data.configured || !status.data.outreachFrom || run.isPending}
                onClick={() => run.mutate("test-email")}
                className="rounded-lg border border-slate-700 px-3 py-2 text-sm hover:bg-slate-800 disabled:opacity-50"
              >
                Send a test email to me
              </button>
            </div>
          )}
          {run.error && (
            <p className="text-sm text-red-300">
              {errorMessage(run.error, "Unable to start the test.")}
            </p>
          )}

          <div>
            <h3 className="text-sm font-medium text-slate-300">Recent runs</h3>
            {status.data.executions.length === 0 ? (
              <p className="mt-2 text-sm text-slate-500">No runs yet.</p>
            ) : (
              <ul className="mt-2 divide-y divide-slate-800 text-sm">
                {status.data.executions.map((execution) => (
                  <li
                    key={execution.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2"
                  >
                    <div className="min-w-0">
                      <p>{WORKFLOW_LABELS[execution.workflow_key] ?? execution.workflow_key}</p>
                      <p className="text-xs text-slate-500">
                        {formatDateTime(execution.created_at)} · attempt {execution.attempt}
                      </p>
                      {execution.error && (
                        <p className="mt-1 text-xs text-red-300">{execution.error}</p>
                      )}
                    </div>
                    <StatusBadge status={execution.status} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </section>
  );
}
