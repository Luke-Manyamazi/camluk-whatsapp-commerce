"use client";

import { FormEvent, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, KeyRound, Mail, ShieldCheck, UserRound } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { supabase } from "@/lib/supabase";
import { isDemoMode } from "@/lib/demo";
import { errorMessage } from "@/lib/query";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDay } from "@/components/admin/tenant";
import { ROLE_LABEL } from "@/components/admin/staff";
import Link from "next/link";

type Profile = {
  userId: string;
  email: string | null;
  name: string | null;
  role: "super_admin" | "support_admin";
  addedAt: string | null;
  lastSignInAt: string | null;
  staffDomain: boolean;
};

const field =
  "mt-2 w-full rounded-xl border border-line-strong bg-bg px-4 py-3 text-sm text-fg outline-none transition placeholder:text-fg-subtle focus:border-brand focus:ring-4 focus:ring-brand/15";

function NameForm({ profile }: { profile: Profile }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState(profile.name ?? "");
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  async function save(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setStatus(null);
    try {
      await apiFetch("/api/platform/profile", { method: "PATCH", body: JSON.stringify({ name }) });
      await queryClient.invalidateQueries({ queryKey: ["platform", "profile"] });
      setStatus({ ok: true, text: "Name saved." });
    } catch (err) {
      setStatus({ ok: false, text: errorMessage(err, "Unable to save your name.") });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} className="space-y-4 p-5">
      <label className="block text-sm font-medium text-fg-soft">
        Full name
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          maxLength={80}
          className={field}
          placeholder="Tendai Moyo"
        />
      </label>
      <label className="block text-sm font-medium text-fg-soft">
        Email
        <input value={profile.email ?? ""} disabled className={`${field} opacity-70`} />
        <span className="mt-1 block text-xs font-normal text-fg-subtle">
          Your email is your login and can only be changed by a super admin re-inviting you.
        </span>
      </label>
      <div className="flex items-center justify-end gap-3">
        {status && (
          <span className={`text-sm ${status.ok ? "text-success" : "text-danger"}`}>
            {status.text}
          </span>
        )}
        <Button type="submit" disabled={saving || !name.trim() || name.trim() === profile.name}>
          {saving ? "Saving…" : "Save name"}
        </Button>
      </div>
    </form>
  );
}

function PasswordForm() {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const mismatch = confirm.length > 0 && confirm !== password;

  async function save(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setStatus(null);
    if (isDemoMode()) {
      setStatus({ ok: true, text: "Password updated (demo, nothing changed)." });
      setSaving(false);
      return;
    }
    const { error } = await supabase.auth.updateUser({ password });
    setSaving(false);
    if (error) return setStatus({ ok: false, text: error.message });
    setPassword("");
    setConfirm("");
    setStatus({ ok: true, text: "Password updated." });
  }

  return (
    <form onSubmit={save} className="space-y-4 p-5">
      <label className="block text-sm font-medium text-fg-soft">
        New password
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          minLength={8}
          required
          autoComplete="new-password"
          className={field}
          placeholder="At least 8 characters"
        />
      </label>
      <label className="block text-sm font-medium text-fg-soft">
        Confirm new password
        <input
          type="password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          required
          autoComplete="new-password"
          className={field}
        />
        {mismatch && <span className="mt-1 block text-xs text-danger">Passwords don’t match.</span>}
      </label>
      <div className="flex items-center justify-end gap-3">
        {status && (
          <span className={`text-sm ${status.ok ? "text-success" : "text-danger"}`}>
            {status.text}
          </span>
        )}
        <Button type="submit" disabled={saving || password.length < 8 || password !== confirm}>
          <KeyRound className="size-4" /> {saving ? "Updating…" : "Update password"}
        </Button>
      </div>
    </form>
  );
}

export default function StaffProfilePage() {
  const query = useQuery({
    queryKey: ["platform", "profile"],
    queryFn: async () => (await apiFetch<{ profile: Profile }>("/api/platform/profile")).profile,
  });
  const profile = query.data;
  const initials = (profile?.name || profile?.email || "?")
    .split(/[\s@.]+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");

  return (
    <div className="space-y-6 p-4 md:p-8">
      <PageHeader
        eyebrow="Team"
        title="My profile"
        description="Your Camluk staff account: name, sign-in details and access level."
      />

      {query.error && (
        <div className="rounded-xl border border-danger/20 bg-danger/10 px-4 py-3 text-sm text-danger">
          {errorMessage(query.error, "Unable to load your profile.")}
        </div>
      )}

      {!profile ? (
        <Skeleton className="h-40 rounded-[var(--radius-card)]" />
      ) : (
        <>
          <Card className="overflow-hidden">
            <div className="relative flex flex-wrap items-center gap-5 bg-[#0b0d12] p-6 text-white">
              <div className="absolute inset-0 bg-[radial-gradient(circle_at_85%_0%,rgba(255,122,26,0.22),transparent_45%)]" />
              <span className="bg-gradient-brand relative grid size-16 place-items-center rounded-2xl text-xl font-bold text-brand-fg shadow-[var(--shadow-glow)]">
                {initials}
              </span>
              <div className="relative min-w-0 flex-1">
                <p className="text-xl font-semibold">{profile.name || "Add your name"}</p>
                <p className="mt-0.5 flex items-center gap-1.5 text-sm text-white/65">
                  <Mail className="size-3.5" /> {profile.email}
                </p>
              </div>
              <div className="relative flex flex-wrap gap-2">
                <span className="flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-semibold">
                  <ShieldCheck className="size-3.5 text-[#ff9a3d]" /> {ROLE_LABEL[profile.role]}
                </span>
              </div>
            </div>
            <dl className="grid gap-4 p-5 text-sm sm:grid-cols-3">
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wider text-fg-subtle">
                  Access
                </dt>
                <dd className="mt-1 text-fg">
                  {profile.role === "super_admin"
                    ? "Everything, including managing staff"
                    : "Businesses and configuration; not staff management"}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wider text-fg-subtle">
                  Staff since
                </dt>
                <dd className="mt-1 text-fg">
                  {profile.addedAt ? formatDay(profile.addedAt) : "—"}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wider text-fg-subtle">
                  Last sign-in
                </dt>
                <dd className="mt-1 text-fg">
                  {profile.lastSignInAt ? new Date(profile.lastSignInAt).toLocaleString() : "—"}
                </dd>
              </div>
            </dl>
          </Card>

          {!profile.staffDomain && (
            <div className="flex gap-3 rounded-xl border border-warning/30 bg-warning/10 p-4 text-sm text-fg">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" />
              <p>
                This login doesn’t use a Camluk email address. Invite your Camluk address from{" "}
                <Link href="/admin/staff" className="font-semibold text-brand-ink hover:underline">
                  Camluk staff
                </Link>{" "}
                as a super admin, sign in with it, then remove this login.
              </p>
            </div>
          )}

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader
                title={
                  <span className="flex items-center gap-2">
                    <UserRound className="size-4 text-fg-subtle" /> Personal details
                  </span>
                }
                description="Shown to other Camluk staff and in the change history."
              />
              <NameForm profile={profile} />
            </Card>
            <Card>
              <CardHeader
                title={
                  <span className="flex items-center gap-2">
                    <KeyRound className="size-4 text-fg-subtle" /> Password
                  </span>
                }
                description="Use a strong password you don’t use anywhere else."
                action={
                  <Badge tone="success">
                    <CheckCircle2 className="size-3" /> Signed in
                  </Badge>
                }
              />
              <PasswordForm />
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
