"use client";

import { FormEvent, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { Globe, Mail, MapPin, Pencil, Phone, Sparkles } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { errorMessage } from "@/lib/query";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import ProfileFields, {
  inputClass,
  profileFrom,
  type BusinessProfile,
} from "@/components/admin/profile-fields";

export type ProfileSource = { id: string; name: string } & Partial<
  Record<keyof BusinessProfile, string | null>
>;

/** Required for the AI engine to tailor research and outreach. */
const KEY_FIELDS: (keyof BusinessProfile)[] = ["industry", "description", "city", "country"];

export function profileCompleteness(source: ProfileSource) {
  const filled = KEY_FIELDS.filter((key) => Boolean(source[key]?.trim()));
  return { filled: filled.length, total: KEY_FIELDS.length };
}

export default function BusinessProfileCard({ business }: { business: ProfileSource }) {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(business.name);
  const [form, setForm] = useState<BusinessProfile>(() => profileFrom(business));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const { filled, total } = profileCompleteness(business);
  const location = [business.city, business.country].filter(Boolean).join(", ");

  function startEditing() {
    setName(business.name);
    setForm(profileFrom(business));
    setError("");
    setEditing(true);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const result = await apiFetch<{ business: ProfileSource }>(
        `/api/platform/businesses/${business.id}`,
        { method: "PATCH", body: JSON.stringify({ name, profile: form }) },
      );
      queryClient.setQueryData<ProfileSource>(["platform", "business", business.id], (current) =>
        current ? { ...current, ...result.business } : current,
      );
      void queryClient.invalidateQueries({ queryKey: ["platform", "overview"] });
      setEditing(false);
    } catch (err) {
      setError(errorMessage(err, "Unable to save the profile."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader
        title={
          <span className="flex items-center gap-2">
            Business profile
            <Badge tone={filled === total ? "success" : "warning"}>
              {filled === total ? "Complete" : `${filled} of ${total} key fields`}
            </Badge>
          </span>
        }
        description="What the business does. The AI engine reads this before it researches prospects or drafts outreach."
        action={
          !editing && (
            <Button variant="outline" size="sm" onClick={startEditing}>
              <Pencil className="size-3.5" /> Edit profile
            </Button>
          )
        }
      />
      <AnimatePresence mode="wait" initial={false}>
        {editing ? (
          <motion.form
            key="edit"
            onSubmit={save}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            className="space-y-5 p-5"
          >
            <label className="block text-sm font-medium text-fg-soft">
              Business name
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                maxLength={120}
                className={inputClass}
              />
            </label>
            <ProfileFields value={form} onChange={setForm} />
            {error && (
              <div className="rounded-xl border border-danger/20 bg-danger/10 p-3 text-sm text-danger">
                {error}
              </div>
            )}
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setEditing(false)}
                disabled={saving}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? "Saving…" : "Save profile"}
              </Button>
            </div>
          </motion.form>
        ) : (
          <motion.div
            key="view"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            className="grid gap-5 p-5 md:grid-cols-[1.4fr_1fr]"
          >
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-fg-subtle">
                {business.industry || "Industry not set"}
              </p>
              {business.description ? (
                <p className="mt-2 text-sm leading-relaxed text-fg">{business.description}</p>
              ) : (
                <button
                  type="button"
                  onClick={startEditing}
                  className="mt-2 flex w-full items-center gap-3 rounded-xl border border-dashed border-line-strong p-4 text-left text-sm text-fg-muted transition hover:border-brand hover:bg-brand-soft/40"
                >
                  <Sparkles className="size-4 shrink-0 text-brand-ink" />
                  Describe what this business sells and to whom, so the AI engine can find the right
                  prospects.
                </button>
              )}
            </div>
            <ul className="space-y-2.5 text-sm">
              {[
                [MapPin, location],
                [Globe, business.website],
                [Phone, business.phone],
                [Mail, business.email],
              ].map(([Icon, value], index) => {
                const IconComponent = Icon as typeof MapPin;
                return (
                  <li key={index} className="flex items-center gap-2.5">
                    <IconComponent className="size-4 shrink-0 text-fg-subtle" />
                    {value ? (
                      <span className="truncate text-fg">{value as string}</span>
                    ) : (
                      <span className="text-fg-subtle">Not set</span>
                    )}
                  </li>
                );
              })}
              <li className="flex flex-wrap gap-2 pt-1">
                <Badge tone="neutral">{business.timezone || "Africa/Harare"}</Badge>
                <Badge tone="neutral">{business.currency || "USD"}</Badge>
              </li>
            </ul>
          </motion.div>
        )}
      </AnimatePresence>
    </Card>
  );
}
