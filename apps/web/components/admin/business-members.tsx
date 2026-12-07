"use client";

import { FormEvent, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { MailPlus, RotateCw, UserMinus, UserPlus, X } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { errorMessage } from "@/lib/query";
import { formatDay } from "@/components/admin/tenant";
import { Badge, type Tone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CardHeader } from "@/components/ui/card";
import { cn } from "@/lib/cn";

export type BusinessMember = {
  id: string;
  user_id: string;
  role: string;
  email: string | null;
  name?: string | null;
  status?: "active" | "invited" | "missing";
  last_sign_in_at?: string | null;
  created_at: string;
};

type MemberRole = "admin" | "member";

const ROLE_LABEL: Record<string, string> = { owner: "Owner", admin: "Admin", member: "Member" };
const ROLE_TONE: Record<string, Tone> = { owner: "brand", admin: "violet", member: "neutral" };
const ROLE_HELP: Record<MemberRole, string> = {
  admin: "Manages the workspace: services, settings, leads and conversations",
  member: "Works day to day: conversations, customers and leads",
};
const STATUS: Record<NonNullable<BusinessMember["status"]>, { label: string; tone: Tone }> = {
  active: { label: "Active", tone: "success" },
  invited: { label: "Invite pending", tone: "warning" },
  missing: { label: "No login", tone: "danger" },
};

const field =
  "mt-2 w-full rounded-xl border border-line-strong bg-bg px-4 py-3 text-sm text-fg outline-none transition placeholder:text-fg-subtle focus:border-brand focus:ring-4 focus:ring-brand/15";

function AddMemberForm({
  businessId,
  onDone,
  onClose,
}: {
  businessId: string;
  onDone: () => Promise<void>;
  onClose: () => void;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<MemberRole>("member");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSending(true);
    setError("");
    setDone("");
    const clean = email.trim().toLowerCase();
    try {
      const result = await apiFetch<{ member: BusinessMember }>(
        `/api/platform/businesses/${businessId}/members`,
        {
          method: "POST",
          body: JSON.stringify({
            email: clean,
            role,
            ...(name.trim() ? { name: name.trim() } : {}),
          }),
        },
      );
      setDone(
        result.member.status === "invited"
          ? `Invite sent to ${clean}. They'll get an email to set a password.`
          : `${clean} now has access to this workspace.`,
      );
      setName("");
      setEmail("");
      setRole("member");
      await onDone();
    } catch (err) {
      setError(errorMessage(err, "Unable to add member."));
    } finally {
      setSending(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4 border-b border-line px-5 pb-5 pt-2">
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold text-fg">Add a team member</p>
        <Button type="button" variant="ghost" size="sm" onClick={onClose} aria-label="Close">
          <X className="size-4" />
        </Button>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <label className="block text-sm font-medium text-fg-soft">
          Email
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            maxLength={254}
            className={field}
            placeholder="name@business.co.zw"
          />
        </label>
        <label className="block text-sm font-medium text-fg-soft">
          Name <span className="font-normal text-fg-subtle">(for new invites)</span>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={80}
            className={field}
            placeholder="Tendai Moyo"
          />
        </label>
      </div>
      <fieldset>
        <legend className="text-sm font-medium text-fg-soft">Role</legend>
        <div className="mt-2 grid gap-2 md:grid-cols-2">
          {(["member", "admin"] as const).map((key) => (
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
                name="member-role"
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
      {(error || done) && (
        <p
          role="status"
          className={cn(
            "rounded-lg px-3 py-2 text-sm",
            error ? "bg-danger/10 text-danger" : "bg-success/10 text-success",
          )}
        >
          {error || done}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-fg-subtle">
          New emails get an invite to set a password. Camluk staff logins can&apos;t be added.
        </p>
        <Button type="submit" disabled={sending || !email.trim()}>
          <MailPlus className="size-4" /> {sending ? "Adding…" : "Add member"}
        </Button>
      </div>
    </form>
  );
}

function MemberRow({
  member,
  businessId,
  index,
  onDone,
}: {
  member: BusinessMember;
  businessId: string;
  index: number;
  onDone: () => Promise<void>;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const isOwner = member.role === "owner";
  const status = member.status ? STATUS[member.status] : null;
  const label = member.name || member.email || member.user_id;
  const path = `/api/platform/businesses/${businessId}/members/${member.id}`;

  async function run(kind: string, url: string, init: RequestInit, done?: string) {
    setBusy(kind);
    setError("");
    setNote("");
    try {
      await apiFetch(url, init);
      if (done) setNote(done);
      await onDone();
    } catch (err) {
      setError(errorMessage(err, "Something went wrong."));
    } finally {
      setBusy(null);
      setConfirmRemove(false);
    }
  }

  return (
    <motion.li
      layout
      initial={{ opacity: 0, x: -6 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ delay: index * 0.05 }}
      className="py-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="flex min-w-0 items-center gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-soft font-display text-sm font-bold text-brand-ink">
            {label.slice(0, 1).toUpperCase()}
          </span>
          <span className="min-w-0">
            <span className="flex flex-wrap items-center gap-2 text-sm font-medium text-fg">
              {label}
              {status && member.status !== "active" && (
                <Badge tone={status.tone} dot>
                  {status.label}
                </Badge>
              )}
            </span>
            <span className="block truncate text-xs text-fg-subtle">
              {member.name && member.email ? `${member.email} · ` : ""}
              Joined {formatDay(member.created_at)}
              {member.last_sign_in_at && ` · last sign-in ${formatDay(member.last_sign_in_at)}`}
            </span>
          </span>
        </span>
        {isOwner ? (
          <Badge tone={ROLE_TONE.owner}>{ROLE_LABEL.owner}</Badge>
        ) : (
          <span className="flex flex-wrap items-center gap-2">
            <select
              value={member.role}
              disabled={busy !== null}
              onChange={(e) =>
                void run("role", path, {
                  method: "PATCH",
                  body: JSON.stringify({ role: e.target.value }),
                })
              }
              aria-label={`Role for ${label}`}
              className="h-9 rounded-lg border border-line-strong bg-surface px-2 text-sm text-fg"
            >
              <option value="admin">Admin</option>
              <option value="member">Member</option>
            </select>
            {member.status === "invited" && (
              <Button
                variant="outline"
                size="sm"
                disabled={busy !== null}
                onClick={() =>
                  void run("resend", `${path}/resend`, { method: "POST" }, "Invite re-sent.")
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
          </span>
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
                Remove {label} from this workspace? They lose access straight away. Their login and
                past activity are kept.
              </span>
              <span className="flex gap-2">
                <Button variant="ghost" size="sm" onClick={() => setConfirmRemove(false)}>
                  Cancel
                </Button>
                <Button
                  variant="danger"
                  size="sm"
                  disabled={busy !== null}
                  onClick={() => void run("remove", path, { method: "DELETE" })}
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

/** Team & access card: platform staff add, re-role, re-invite and remove workspace members. */
export default function BusinessMembers({
  businessId,
  members,
  queryKey,
  archived,
}: {
  businessId: string;
  members: BusinessMember[];
  queryKey: readonly unknown[];
  archived: boolean;
}) {
  const queryClient = useQueryClient();
  const [adding, setAdding] = useState(false);
  const refresh = () => queryClient.invalidateQueries({ queryKey });
  const count = members.length;

  return (
    <>
      <CardHeader
        title="Team & access"
        description={`${count} member${count === 1 ? "" : "s"} with access to this workspace`}
        action={
          <Button
            variant="outline"
            size="sm"
            disabled={archived || adding}
            title={archived ? "Restore the business to add members" : undefined}
            onClick={() => setAdding(true)}
          >
            <UserPlus className="size-3.5" /> Add member
          </Button>
        }
      />
      <AnimatePresence>
        {adding && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <AddMemberForm
              businessId={businessId}
              onDone={refresh}
              onClose={() => setAdding(false)}
            />
          </motion.div>
        )}
      </AnimatePresence>
      <ul className="divide-y divide-line px-5 pb-2 pt-3">
        {members.map((member, i) => (
          <MemberRow
            key={member.id}
            member={member}
            businessId={businessId}
            index={i}
            onDone={refresh}
          />
        ))}
      </ul>
    </>
  );
}
