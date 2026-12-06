"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";
import { errorMessage } from "@/lib/query";
import StatusBadge from "./StatusBadge";

interface OutreachSettings {
  enabled: boolean;
  testMode: boolean;
  testRecipient: string | null;
  senderName: string;
  postalAddress: string;
  timezone: string;
  windowStartHour: number;
  windowEndHour: number;
  sendDays: number[];
}

interface OutreachResponse {
  settings: OutreachSettings;
  isDefault: boolean;
  server: { globallyEnabled: boolean; n8nReady: boolean; from: string | null };
}

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function Form({
  initial,
  role,
  server,
}: {
  initial: OutreachSettings;
  role: string | null;
  server: OutreachResponse["server"];
}) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState(initial);
  const canEdit = role === "owner" || role === "admin";
  const set = <K extends keyof OutreachSettings>(key: K, value: OutreachSettings[K]) =>
    setForm((current) => ({ ...current, [key]: value }));
  const save = useMutation({
    mutationFn: (settings: OutreachSettings) =>
      apiFetch<OutreachResponse>("/api/engine/outreach/settings", {
        method: "PUT",
        body: JSON.stringify(settings),
      }),
    onSuccess: (data) => queryClient.setQueryData(["engine", "outreach-settings"], data),
  });
  const live = form.enabled && !form.testMode;
  const blockers = [
    !server.globallyEnabled && "OUTREACH_ENABLED is not true on the API service",
    !server.n8nReady && "n8n is not connected",
    !server.from && "OUTREACH_FROM is not set",
  ].filter(Boolean) as string[];

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate({ ...form, testRecipient: form.testRecipient?.trim() || null });
      }}
    >
      <fieldset disabled={!canEdit} className="space-y-4">
        <label className="flex items-center gap-3 text-sm">
          <input
            type="checkbox"
            checked={form.enabled}
            onChange={(e) => set("enabled", e.target.checked)}
          />
          Send approved campaigns
        </label>
        <label className="flex items-center gap-3 text-sm">
          <input
            type="checkbox"
            checked={form.testMode}
            onChange={(e) => set("testMode", e.target.checked)}
          />
          Test mode: deliver every email to the test inbox instead of the prospect
        </label>
        {live && (
          <p className="rounded-lg border border-warning/30 bg-warning/5 p-3 text-sm text-warning">
            Live mode emails real prospects. Only the owner can save this. Make sure your
            business&apos;s data-protection obligations (POTRAZ) are covered first.
          </p>
        )}
        <div className="grid gap-4 md:grid-cols-2">
          <label className="block text-sm">
            <span className="text-fg-soft">Test inbox</span>
            <input
              type="email"
              value={form.testRecipient ?? ""}
              onChange={(e) => set("testRecipient", e.target.value)}
              className="mt-1 w-full rounded-xl border border-line-strong bg-surface px-3 py-2"
              placeholder="you@yourbusiness.co.zw"
            />
          </label>
          <label className="block text-sm">
            <span className="text-fg-soft">Sender name (shown in every footer)</span>
            <input
              value={form.senderName}
              onChange={(e) => set("senderName", e.target.value)}
              className="mt-1 w-full rounded-xl border border-line-strong bg-surface px-3 py-2"
              placeholder="Your business name"
            />
          </label>
          <label className="block text-sm md:col-span-2">
            <span className="text-fg-soft">Postal address (shown in every footer)</span>
            <input
              value={form.postalAddress}
              onChange={(e) => set("postalAddress", e.target.value)}
              className="mt-1 w-full rounded-xl border border-line-strong bg-surface px-3 py-2"
            />
          </label>
          <label className="block text-sm">
            <span className="text-fg-soft">Send from (hour)</span>
            <input
              type="number"
              min={0}
              max={23}
              value={form.windowStartHour}
              onChange={(e) => set("windowStartHour", Number(e.target.value))}
              className="mt-1 w-full rounded-xl border border-line-strong bg-surface px-3 py-2"
            />
          </label>
          <label className="block text-sm">
            <span className="text-fg-soft">Until (hour, {form.timezone})</span>
            <input
              type="number"
              min={1}
              max={24}
              value={form.windowEndHour}
              onChange={(e) => set("windowEndHour", Number(e.target.value))}
              className="mt-1 w-full rounded-xl border border-line-strong bg-surface px-3 py-2"
            />
          </label>
        </div>
        <div className="flex flex-wrap gap-2 text-sm">
          {DAYS.map((day, index) => (
            <label
              key={day}
              className="flex items-center gap-1.5 rounded-lg border border-line-strong px-2 py-1"
            >
              <input
                type="checkbox"
                checked={form.sendDays.includes(index)}
                onChange={(e) =>
                  set(
                    "sendDays",
                    e.target.checked
                      ? [...form.sendDays, index].sort()
                      : form.sendDays.filter((d) => d !== index),
                  )
                }
              />
              {day}
            </label>
          ))}
        </div>
      </fieldset>
      {canEdit ? (
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={save.isPending}
            className="rounded-lg bg-brand px-4 py-2 text-sm font-medium text-brand-fg disabled:opacity-50"
          >
            {save.isPending ? "Saving…" : "Save outreach settings"}
          </button>
          {save.isSuccess && <span className="text-sm text-success">Saved.</span>}
          {save.error && (
            <span className="text-sm text-danger">
              {errorMessage(save.error, "Unable to save.")}
            </span>
          )}
        </div>
      ) : (
        <p className="text-sm text-fg-muted">
          Only owners and admins can change outreach settings.
        </p>
      )}
      {form.enabled && blockers.length > 0 && (
        <p className="text-sm text-warning">Nothing will send yet: {blockers.join("; ")}.</p>
      )}
    </form>
  );
}

/** Sending switch, test mode, sender identity and window. Nothing sends while off. */
export default function OutreachSettingsPanel({ role }: { role: string | null }) {
  const query = useQuery({
    queryKey: ["engine", "outreach-settings"],
    queryFn: () => apiFetch<OutreachResponse>("/api/engine/outreach/settings"),
  });
  const state = !query.data
    ? null
    : !query.data.settings.enabled
      ? "off"
      : query.data.settings.testMode
        ? "test_mode"
        : "live";
  return (
    <section className="max-w-3xl space-y-4 rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)] p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold">Outreach</h2>
          <p className="mt-1 text-sm text-fg-muted">
            Approved campaigns are sent within these hours and each campaign&apos;s daily limit.
            Every email carries the sender identity and an unsubscribe link.
          </p>
        </div>
        {state && <StatusBadge status={state} />}
      </div>
      {query.isPending ? (
        <p className="text-sm text-fg-muted">Loading…</p>
      ) : query.isError ? (
        <p className="text-sm text-danger">
          {errorMessage(query.error, "Unable to load outreach settings.")}
        </p>
      ) : (
        <Form
          key={JSON.stringify(query.data.settings)}
          initial={query.data.settings}
          role={role}
          server={query.data.server}
        />
      )}
    </section>
  );
}
