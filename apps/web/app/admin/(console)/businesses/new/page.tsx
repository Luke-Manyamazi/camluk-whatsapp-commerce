"use client";

import { FormEvent, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Building2, KeyRound, Mail, Sparkles, UserRound } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { PageHeader } from "@/components/ui/page-header";
import { Button, ButtonLink } from "@/components/ui/button";
import ProfileFields, {
  EMPTY_PROFILE,
  inputClass,
  type BusinessProfile,
} from "@/components/admin/profile-fields";
import { cn } from "@/lib/cn";

const slugify = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

function Section({
  icon,
  title,
  description,
  children,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <section className="border-t border-line pt-6 first:border-t-0 first:pt-0">
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand-ink">
          {icon}
        </span>
        <div>
          <h2 className="font-semibold text-fg">{title}</h2>
          <p className="mt-0.5 text-sm text-fg-muted">{description}</p>
        </div>
      </div>
      <div className="mt-5">{children}</div>
    </section>
  );
}

export default function CreateBusinessPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [profile, setProfile] = useState<BusinessProfile>(EMPTY_PROFILE);
  const [ownerEmail, setOwnerEmail] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const [access, setAccess] = useState<"invite" | "password">("invite");
  const [ownerPassword, setOwnerPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  function handleName(value: string) {
    if (!slug || slug === slugify(name)) setSlug(slugify(value));
    setName(value);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      const result = await apiFetch<{ business: { id: string } }>("/api/platform/businesses", {
        method: "POST",
        body: JSON.stringify({
          name,
          slug,
          profile,
          ownerEmail,
          ownerName,
          inviteOwner: access === "invite",
          ownerPassword: access === "password" && ownerPassword ? ownerPassword : undefined,
        }),
      });
      router.replace(`/admin/businesses/${result.business.id}/onboarding`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to create business.");
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6 p-4 md:p-8">
      <PageHeader
        eyebrow="Platform"
        title="Create a business"
        description="Set up an isolated workspace, describe the business for the AI engine, and give the owner access."
      />
      <div className="max-w-3xl">
        <form
          onSubmit={submit}
          className="space-y-8 rounded-[var(--radius-card)] border border-line bg-surface p-6 shadow-[var(--shadow-card)] sm:p-8"
        >
          <Section
            icon={<Building2 className="size-4" />}
            title="Business"
            description="The name and web address of the new workspace."
          >
            <div className="grid gap-5 sm:grid-cols-2">
              <label className="block text-sm font-medium text-fg-soft">
                Business name
                <input
                  value={name}
                  onChange={(e) => handleName(e.target.value)}
                  required
                  maxLength={120}
                  className={inputClass}
                  placeholder="Savanna Home & Hardware"
                />
              </label>
              <label className="block text-sm font-medium text-fg-soft">
                Slug
                <div className="relative">
                  <span className="pointer-events-none absolute left-4 top-1/2 mt-1 -translate-y-1/2 text-fg-subtle">
                    /
                  </span>
                  <input
                    value={slug}
                    onChange={(e) => setSlug(e.target.value.toLowerCase())}
                    required
                    pattern="[a-z0-9-]+"
                    className={cn(inputClass, "pl-7")}
                    placeholder="savanna"
                  />
                </div>
              </label>
            </div>
          </Section>

          <Section
            icon={<Sparkles className="size-4" />}
            title="Business profile"
            description="What the business does and where. The AI engine uses this when it researches prospects and writes outreach. You can edit it later."
          >
            <ProfileFields value={profile} onChange={setProfile} />
          </Section>

          <Section
            icon={<UserRound className="size-4" />}
            title="Business owner"
            description="An existing account with this email is reused; otherwise a new owner account is created."
          >
            <div className="grid gap-5 sm:grid-cols-2">
              <label className="block text-sm font-medium text-fg-soft">
                Owner name
                <input
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  className={inputClass}
                  placeholder="Tendai Moyo"
                />
              </label>
              <label className="block text-sm font-medium text-fg-soft">
                Owner email
                <input
                  type="email"
                  value={ownerEmail}
                  onChange={(e) => setOwnerEmail(e.target.value)}
                  required
                  className={inputClass}
                  placeholder="owner@business.co.zw"
                />
              </label>
            </div>
            <fieldset className="mt-5">
              <legend className="text-sm font-medium text-fg-soft">
                Access for a new owner account
              </legend>
              <div className="mt-2 grid gap-3 sm:grid-cols-2">
                {(
                  [
                    [
                      "invite",
                      <Mail key="i" className="size-4" />,
                      "Email an invite",
                      "They choose their own password from the link.",
                    ],
                    [
                      "password",
                      <KeyRound key="p" className="size-4" />,
                      "Set a password",
                      "You share the password with them yourself.",
                    ],
                  ] as const
                ).map(([key, icon, label, hint]) => (
                  <label
                    key={key}
                    className={cn(
                      "flex cursor-pointer gap-3 rounded-xl border p-4 transition",
                      access === key
                        ? "border-brand bg-brand-soft/60 ring-4 ring-brand/10"
                        : "border-line-strong hover:bg-surface-2",
                    )}
                  >
                    <input
                      type="radio"
                      name="access"
                      value={key}
                      checked={access === key}
                      onChange={() => setAccess(key)}
                      className="sr-only"
                    />
                    <span className={access === key ? "text-brand-ink" : "text-fg-subtle"}>
                      {icon}
                    </span>
                    <span>
                      <span className="block text-sm font-semibold text-fg">{label}</span>
                      <span className="mt-0.5 block text-xs text-fg-muted">{hint}</span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
            {access === "password" && (
              <label className="mt-5 block text-sm font-medium text-fg-soft">
                Password for a new owner account
                <input
                  type="password"
                  value={ownerPassword}
                  onChange={(e) => setOwnerPassword(e.target.value)}
                  minLength={8}
                  autoComplete="new-password"
                  className={inputClass}
                  placeholder="Minimum 8 characters; leave blank for an existing account"
                />
              </label>
            )}
          </Section>

          {error && (
            <div className="rounded-xl border border-danger/20 bg-danger/10 p-4 text-sm text-danger">
              {error}
            </div>
          )}
          <div className="flex flex-wrap items-center justify-end gap-3 border-t border-line pt-6">
            <ButtonLink href="/admin" variant="outline" size="lg">
              Cancel
            </ButtonLink>
            <Button type="submit" size="lg" disabled={loading}>
              {loading ? "Creating…" : "Create business"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
