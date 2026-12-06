"use client";

import { FormEvent, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { Lock, MailPlus, RotateCw, ShieldCheck, UserMinus, Users } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { errorMessage } from "@/lib/query";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { StatCard } from "@/components/ui/stat-card";
import { formatDay } from "@/components/admin/tenant";
import {
  ROLE_HELP,
  ROLE_LABEL,
  STAFF_STATUS,
  type StaffMember,
  type StaffRole,
} from "@/components/admin/staff";
import { cn } from "@/lib/cn";

type StaffResponse = {
  staff: StaffMember[];
  allowedDomains: string[];
  canManage: boolean;
  currentUserId: string;
};

const field =
  "mt-2 w-full rounded-xl border border-line-strong bg-bg px-4 py-3 text-sm text-fg outline-none transition placeholder:text-fg-subtle focus:border-brand focus:ring-4 focus:ring-brand/15";

const STAFF_KEY = ["platform", "staff"];

function domainOf(email: string) {
  const at = email.lastIndexOf("@");
  return at > 0 ? email.slice(at + 1).toLowerCase() : "";
}

function InviteForm({ domains }: { domains: string[] }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<StaffRole>("support_admin");
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const trimmed = email.trim().toLowerCase();
  const wrongDomain = trimmed.includes("@") && !domains.includes(domainOf(trimmed));

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSending(true);
    setStatus(null);
    try {
      await apiFetch("/api/platform/staff", {
        method: "POST",
        body: JSON.stringify({ name, email: trimmed, role }),
      });
      setStatus({ ok: true, text: `Invite sent to ${trimmed}.` });
      setName("");
      setEmail("");
      setRole("support_admin");
      await queryClient.invalidateQueries({ queryKey: STAFF_KEY });
    } catch (err) {
      setStatus({ ok: false, text: errorMessage(err, "Unable to invite.") });
    } finally {
      setSending(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4 p-5">
      <label className="block text-sm font-medium text-fg-soft">
        Full name
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          maxLength={80}
          className={field}
          placeholder="Rudo Chikwanha"
        />
      </label>
      <label className="block text-sm font-medium text-fg-soft">
        Camluk email
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          className={cn(
            field,
            wrongDomain && "border-danger focus:border-danger focus:ring-danger/15",
          )}
          placeholder={`name@${domains[0] ?? "camluk.co.zw"}`}
          aria-invalid={wrongDomain}
        />
        <span
          className={cn(
            "mt-1 block text-xs font-normal",
            wrongDomain ? "text-danger" : "text-fg-subtle",
          )}
        >
          {wrongDomain
            ? `Only ${domains.map((d) => `@${d}`).join(", ")} addresses can be staff. Personal emails like Gmail aren't allowed.`
            : `Must be a ${domains.map((d) => `@${d}`).join(" or ")} address.`}
        </span>
      </label>
      <fieldset>
        <legend className="text-sm font-medium text-fg-soft">Access</legend>
        <div className="mt-2 grid gap-2">
          {(["support_admin", "super_admin"] as const).map((key) => (
            <label
              key={key}
              className={cn(
                "flex cursor-pointer gap-3 rounded-xl border p-3 transition",
                role === key
                  ? "border-brand bg-brand-soft/50 ring-4 ring-brand/10"
                  : "border-line-strong hover:bg-surface-2",
              )}
            >
              <input
                type="radio"
                name="role"
                checked={role === key}
                onChange={() => setRole(key)}
                className="mt-1 accent-[var(--color-brand)]"
              />
              <span>
                <span className="block text-sm font-semibold text-fg">{ROLE_LABEL[key]}</span>
                <span className="block text-xs text-fg-muted">{ROLE_HELP[key]}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      {status && (
        <p
          role="status"
          className={cn(
            "rounded-lg px-3 py-2 text-sm",
            status.ok ? "bg-success/10 text-success" : "bg-danger/10 text-danger",
          )}
        >
          {status.text}
        </p>
      )}
      <Button
        type="submit"
        className="w-full"
        disabled={sending || wrongDomain || !name.trim() || !trimmed}
      >
        <MailPlus className="size-4" /> {sending ? "Sending invite…" : "Send invite"}
      </Button>
      <p className="text-center text-xs text-fg-subtle">
        They get an email to set their own password, then sign in at /admin/login.
      </p>
    </form>
  );
}

function StaffRow({
  member,
  isYou,
  canManage,
}: {
  member: StaffMember;
  isYou: boolean;
  canManage: boolean;
}) {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const status = STAFF_STATUS[member.status];
  const initials = (member.name || member.email || "?")
    .split(/[\s@.]+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");

  async function run(label: string, path: string, init: RequestInit, done?: string) {
    setBusy(label);
    setError("");
    setNote("");
    try {
      await apiFetch(path, init);
      if (done) setNote(done);
      await queryClient.invalidateQueries({ queryKey: STAFF_KEY });
    } catch (err) {
      setError(errorMessage(err, "Something went wrong."));
    } finally {
      setBusy(null);
      setConfirmRemove(false);
    }
  }

  return (
    <motion.li layout className="px-5 py-4">
      <div className="flex flex-wrap items-center gap-4">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-surface-2 text-sm font-bold text-fg-soft">
          {initials}
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2 font-medium text-fg">
            {member.name || member.email}
            {isYou && <Badge tone="brand">You</Badge>}
            <Badge tone={status.tone} dot>
              {status.label}
            </Badge>
          </p>
          <p className="truncate text-sm text-fg-muted">
            {member.email} · added {formatDay(member.addedAt)}
            {member.lastSignInAt && ` · last sign-in ${formatDay(member.lastSignInAt)}`}
          </p>
        </div>
        {canManage && !isYou ? (
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={member.role}
              disabled={busy !== null}
              onChange={(e) =>
                void run("role", `/api/platform/staff/${member.userId}`, {
                  method: "PATCH",
                  body: JSON.stringify({ role: e.target.value }),
                })
              }
              aria-label={`Role for ${member.email}`}
              className="h-9 rounded-lg border border-line-strong bg-surface px-2 text-sm text-fg"
            >
              <option value="support_admin">Support admin</option>
              <option value="super_admin">Super admin</option>
            </select>
            {member.status === "invited" && (
              <Button
                variant="outline"
                size="sm"
                disabled={busy !== null}
                onClick={() =>
                  void run(
                    "resend",
                    `/api/platform/staff/${member.userId}/resend`,
                    { method: "POST" },
                    "Invite re-sent.",
                  )
                }
              >
                <RotateCw className="size-3.5" /> {busy === "resend" ? "Sending…" : "Resend"}
              </Button>
            )}
            <Button
              variant="ghost"
              size="sm"
              disabled={busy !== null}
              onClick={() => setConfirmRemove(true)}
              className="text-danger hover:bg-danger/10"
            >
              <UserMinus className="size-3.5" /> Remove
            </Button>
          </div>
        ) : (
          <Badge tone={member.role === "super_admin" ? "brand" : "info"}>
            <ShieldCheck className="size-3" /> {ROLE_LABEL[member.role]}
          </Badge>
        )}
      </div>
      <AnimatePresence>
        {confirmRemove && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-danger/25 bg-danger/5 p-3 text-sm">
              <span className="text-fg">
                Remove {member.name || member.email}? Their platform access ends and their login is
                blocked. Their past actions stay in the audit log.
              </span>
              <span className="flex gap-2">
                <Button variant="ghost" size="sm" onClick={() => setConfirmRemove(false)}>
                  Cancel
                </Button>
                <Button
                  variant="danger"
                  size="sm"
                  disabled={busy !== null}
                  onClick={() =>
                    void run("remove", `/api/platform/staff/${member.userId}`, {
                      method: "DELETE",
                    })
                  }
                >
                  {busy === "remove" ? "Removing…" : "Remove access"}
                </Button>
              </span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      {(error || note) && (
        <p className={cn("mt-2 text-sm", error ? "text-danger" : "text-success")}>
          {error || note}
        </p>
      )}
    </motion.li>
  );
}

export default function StaffPage() {
  const query = useQuery({
    queryKey: STAFF_KEY,
    queryFn: () => apiFetch<StaffResponse>("/api/platform/staff"),
  });
  const data = query.data;
  const staff = data?.staff ?? [];

  return (
    <div className="space-y-6 p-4 md:p-8">
      <PageHeader
        eyebrow="Team"
        title="Camluk staff"
        description="People who can sign in to the platform. Staff logins are separate from business logins and must use a Camluk email address."
      />

      {query.error && (
        <div className="rounded-xl border border-danger/20 bg-danger/10 px-4 py-3 text-sm text-danger">
          {errorMessage(query.error, "Unable to load staff.")}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Staff"
          value={query.isPending ? "—" : staff.filter((s) => s.status !== "disabled").length}
          icon={Users}
          accent="brand"
          index={0}
          hint="With platform access"
        />
        <StatCard
          label="Super admins"
          value={query.isPending ? "—" : staff.filter((s) => s.role === "super_admin").length}
          icon={ShieldCheck}
          accent="violet"
          index={1}
          hint="Can manage staff"
        />
        <StatCard
          label="Invites pending"
          value={query.isPending ? "—" : staff.filter((s) => s.status === "invited").length}
          icon={MailPlus}
          accent="warning"
          index={2}
          hint="Not signed in yet"
        />
      </div>

      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <Card>
          <CardHeader title="Team" description="Everyone with access to the platform console." />
          {query.isPending ? (
            <div className="space-y-3 p-5">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-14" />
              ))}
            </div>
          ) : (
            <ul className="divide-y divide-line">
              {staff.map((member) => (
                <StaffRow
                  key={member.userId}
                  member={member}
                  isYou={member.userId === data?.currentUserId}
                  canManage={Boolean(data?.canManage)}
                />
              ))}
            </ul>
          )}
        </Card>

        <Card className="h-fit overflow-hidden">
          <div className="relative bg-[#0b0d12] px-5 py-4 text-white">
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_90%_0%,rgba(255,122,26,0.25),transparent_50%)]" />
            <h2 className="relative font-semibold">Invite a staff member</h2>
            <p className="relative mt-1 text-sm text-white/65">
              Camluk email addresses only. Every change is recorded in the audit log.
            </p>
          </div>
          {data?.canManage ? (
            <InviteForm domains={data.allowedDomains} />
          ) : (
            <p className="flex gap-2 p-5 text-sm text-fg-muted">
              <Lock className="mt-0.5 size-4 shrink-0" /> Only super admins can invite or remove
              staff.
            </p>
          )}
        </Card>
      </div>
    </div>
  );
}
