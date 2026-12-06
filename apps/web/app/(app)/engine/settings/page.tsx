"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import IntegrationsPanel from "@/components/engine/IntegrationsPanel";
import OutreachSettingsPanel from "@/components/engine/OutreachSettingsPanel";
import { apiFetch } from "@/lib/api";
import { useActiveRole } from "@/lib/engine";
import { errorMessage } from "@/lib/query";

interface GrowthProfile {
  icp: {
    regions: string[];
    industries: string[];
    sizes: string[];
    needSignals: string[];
    disqualifiers: string[];
  };
  weights: { fit: number; need: number; reach: number };
  qualifyThreshold: number;
}

type ListKey = keyof GrowthProfile["icp"];

const LISTS: Array<{ key: ListKey; label: string; hint: string }> = [
  { key: "industries", label: "Industries", hint: "One per line, e.g. schools" },
  { key: "regions", label: "Regions", hint: "One per line, e.g. Harare" },
  { key: "sizes", label: "Business sizes", hint: "One per line, e.g. small business" },
  {
    key: "needSignals",
    label: "Need signals",
    hint: "One per line, lower_case_with_underscores. Agents may only cite these.",
  },
  { key: "disqualifiers", label: "Disqualifiers", hint: "One per line" },
];

function toLines(values: string[]) {
  return values.join("\n");
}

function fromLines(text: string) {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

function ProfileForm({ initial, canEdit }: { initial: GrowthProfile; canEdit: boolean }) {
  const queryClient = useQueryClient();
  const [lists, setLists] = useState<Record<ListKey, string>>(() => ({
    industries: toLines(initial.icp.industries),
    regions: toLines(initial.icp.regions),
    sizes: toLines(initial.icp.sizes),
    needSignals: toLines(initial.icp.needSignals),
    disqualifiers: toLines(initial.icp.disqualifiers),
  }));
  const [weights, setWeights] = useState(initial.weights);
  const [threshold, setThreshold] = useState(initial.qualifyThreshold);
  const total = Math.round((weights.fit + weights.need + weights.reach) * 100) / 100;

  const save = useMutation({
    mutationFn: () =>
      apiFetch("/api/engine/growth-profile", {
        method: "PUT",
        body: JSON.stringify({
          icp: {
            industries: fromLines(lists.industries),
            regions: fromLines(lists.regions),
            sizes: fromLines(lists.sizes),
            needSignals: fromLines(lists.needSignals),
            disqualifiers: fromLines(lists.disqualifiers),
          },
          weights,
          qualifyThreshold: threshold,
        }),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["engine", "growth-profile"] }),
  });

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate();
      }}
      className="space-y-6"
    >
      <fieldset disabled={!canEdit} className="grid gap-4 md:grid-cols-2">
        {LISTS.map((list) => (
          <label
            key={list.key}
            className="block rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)] p-4"
          >
            <span className="text-sm font-medium">{list.label}</span>
            <span className="mt-1 block text-xs text-fg-subtle">{list.hint}</span>
            <textarea
              value={lists[list.key]}
              onChange={(event) => setLists({ ...lists, [list.key]: event.target.value })}
              rows={9}
              className="mt-2 w-full rounded-xl border border-line-strong bg-surface px-3 py-2 text-sm outline-none transition focus:border-brand focus:ring-4 focus:ring-brand/15 disabled:opacity-70"
            />
          </label>
        ))}
        <div className="rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)] p-4">
          <span className="text-sm font-medium">Scoring</span>
          <span className="mt-1 block text-xs text-fg-subtle">
            Weights must add up to 1 (now {total}). Prospects at or above the threshold, with a
            reachable contact, are qualified.
          </span>
          <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
            {(["fit", "need", "reach"] as const).map((key) => (
              <label key={key} className="block">
                <span className="capitalize text-fg-muted">{key}</span>
                <input
                  type="number"
                  step="0.05"
                  min={0}
                  max={1}
                  value={weights[key]}
                  onChange={(event) =>
                    setWeights({ ...weights, [key]: Number(event.target.value) })
                  }
                  className="mt-1 w-full rounded-xl border border-line-strong bg-surface px-3 py-2 outline-none transition focus:border-brand focus:ring-4 focus:ring-brand/15"
                />
              </label>
            ))}
            <label className="block">
              <span className="text-fg-muted">Threshold</span>
              <input
                type="number"
                min={1}
                max={100}
                value={threshold}
                onChange={(event) => setThreshold(Number(event.target.value))}
                className="mt-1 w-full rounded-xl border border-line-strong bg-surface px-3 py-2 outline-none transition focus:border-brand focus:ring-4 focus:ring-brand/15"
              />
            </label>
          </div>
        </div>
      </fieldset>
      {canEdit ? (
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={save.isPending}
            className="rounded-lg bg-brand px-4 py-2 text-sm font-medium text-brand-fg hover:bg-brand-hover disabled:opacity-50"
          >
            {save.isPending ? "Saving…" : "Save profile"}
          </button>
          {save.isSuccess && <p className="text-sm text-success">Saved.</p>}
          {save.error && (
            <p className="text-sm text-danger">{errorMessage(save.error, "Unable to save.")}</p>
          )}
        </div>
      ) : (
        <p className="text-sm text-fg-muted">Only owners and admins can change this profile.</p>
      )}
    </form>
  );
}

export default function EngineSettingsPage() {
  const role = useActiveRole();
  const profile = useQuery({
    queryKey: ["engine", "growth-profile"],
    queryFn: () =>
      apiFetch<{ profile: GrowthProfile; isDefault: boolean }>("/api/engine/growth-profile"),
  });

  return (
    <div>
      <div>
        <section className="min-w-0">
          <header className="px-4 pt-6 md:px-8 md:pt-8">
            <h1 className="text-2xl font-bold text-fg md:text-[28px]">Engine settings</h1>
            <p className="mt-1 text-sm text-fg-muted">
              Who the engine looks for, how it scores them, and how it sends.
              {profile.data?.isDefault && " Showing the default profile until you save your own."}
            </p>
          </header>
          <div className="space-y-8 p-4 md:p-8">
            <IntegrationsPanel canTest={role === "owner" || role === "admin"} />
            <OutreachSettingsPanel role={role} />
            {profile.isPending ? (
              <p className="text-sm text-fg-muted">Loading…</p>
            ) : profile.isError ? (
              <p className="text-sm text-danger">
                {errorMessage(profile.error, "Unable to load the profile.")}
              </p>
            ) : (
              <ProfileForm
                key={JSON.stringify(profile.data.profile)}
                initial={profile.data.profile}
                canEdit={role === "owner" || role === "admin"}
              />
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
