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
          <p className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-sm text-amber-200">
            Live mode emails real prospects. Only the owner can save this. Make sure Camluk&apos;s
            data-protection obligations (POTRAZ) are covered first.
          </p>
        )}
        <div className="grid gap-4 md:grid-cols-2">
          <label className="block text-sm">
            <span className="text-slate-300">Test inbox</span>
            <input
              type="email"
              value={form.testRecipient ?? ""}
              onChange={(e) => set("testRecipient", e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2"
              placeholder="you@camluk.co.za"
            />
          </label>
          <label className="block text-sm">
            <span className="text-slate-300">Sender name (shown in every footer)</span>
            <input
              value={form.senderName}
              onChange={(e) => set("senderName", e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2"
              placeholder="Camluk Technologies"
            />
          </label>
          <label className="block text-sm md:col-span-2">
            <span className="text-slate-300">Postal address (shown in every footer)</span>
            <input
              value={form.postalAddress}
              onChange={(e) => set("postalAddress", e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2"
            />
          </label>
          <label className="block text-sm">
            <span className="text-slate-300">Send from (hour)</span>
            <input
              type="number"
              min={0}
              max={23}
              value={form.windowStartHour}
              onChange={(e) => set("windowStartHour", Number(e.target.value))}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2"
            />
          </label>
          <label className="block text-sm">
            <span className="text-slate-300">Until (hour, {form.timezone})</span>
            <input
              type="number"
              min={1}
              max={24}
              value={form.windowEndHour}
              onChange={(e) => set("windowEndHour", Number(e.target.value))}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2"
            />
          </label>
        </div>
        <div className="flex flex-wrap gap-2 text-sm">
          {DAYS.map((day, index) => (
            <label
              key={day}
              className="flex items-center gap-1.5 rounded-lg border border-slate-700 px-2 py-1"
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
            className="rounded-lg bg-white px-4 py-2 text-sm font-medium text-slate-950 disabled:opacity-50"
          >
            {save.isPending ? "Saving…" : "Save outreach settings"}
          </button>
          {save.isSuccess && <span className="text-sm text-emerald-300">Saved.</span>}
          {save.error && (
            <span className="text-sm text-red-300">
              {errorMessage(save.error, "Unable to save.")}
            </span>
          )}
        </div>
      ) : (
        <p className="text-sm text-slate-400">
          Only owners and admins can change outreach settings.
        </p>
      )}
      {form.enabled && blockers.length > 0 && (
        <p className="text-sm text-amber-200">Nothing will send yet: {blockers.join("; ")}.</p>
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
    <section className="max-w-3xl space-y-4 rounded-xl border border-slate-800 bg-slate-900 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold">Outreach</h2>
          <p className="mt-1 text-sm text-slate-400">
            Approved campaigns are sent within these hours and each campaign&apos;s daily limit.
            Every email carries the sender identity and an unsubscribe link.
          </p>
        </div>
        {state && <StatusBadge status={state} />}
      </div>
      {query.isPending ? (
        <p className="text-sm text-slate-400">Loading…</p>
      ) : query.isError ? (
        <p className="text-sm text-red-300">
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
