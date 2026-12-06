"use client";

import { FormEvent, useState, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import AuthLayout from "@/components/auth/auth-layout";
import { supabase } from "@/lib/supabase";

const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL || "https://camluk-whatsapp-commerce-web.onrender.com"
).replace(/\/$/, "");

function ForgotPasswordPageInner() {
  const staff = useSearchParams().get("portal") === "staff";
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError("");
    setSent(false);

    const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${SITE_URL}/reset-password${staff ? "?portal=staff" : ""}`,
    });

    if (resetError) {
      setError(resetError.message);
      setLoading(false);
      return;
    }

    // Keep the response generic so this page does not reveal whether an email
    // address belongs to an account.
    setSent(true);
    setLoading(false);
  }

  return (
    <AuthLayout variant={staff ? "staff" : "business"}>
      <h1 className="text-3xl font-bold text-fg">Reset your password</h1>
      <p className="mt-2 text-sm text-fg-muted">
        Enter your account email and we&apos;ll send a password reset link.
      </p>

      <form onSubmit={handleSubmit} className="mt-6 space-y-5">
        <div>
          <label htmlFor="email" className="mb-2 block text-sm font-medium text-fg-soft">
            Email
          </label>
          <input
            id="email"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
            autoComplete="email"
            className="h-12 w-full rounded-xl border border-line-strong bg-surface px-4 text-fg outline-none transition focus:border-brand focus:ring-4 focus:ring-brand/15"
            placeholder="you@example.com"
          />
        </div>

        {sent && (
          <div className="rounded-lg border border-success/30 bg-success/10 px-4 py-3 text-sm text-success">
            If an account exists for that email, a password reset link has been sent. Check your
            inbox and spam folder.
          </div>
        )}

        {error && (
          <div className="rounded-lg border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          className="h-12 w-full rounded-xl bg-brand font-semibold shadow-[var(--shadow-glow)] text-brand-fg transition hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
        >
          {loading ? "Sending..." : "Send reset link"}
        </button>
      </form>

      <div className="mt-5 text-center">
        <Link
          href={staff ? "/admin/login" : "/login"}
          className="text-sm text-fg-muted underline-offset-4 hover:text-fg hover:underline"
        >
          Back to sign in
        </Link>
      </div>
    </AuthLayout>
  );
}

export default function ForgotPasswordPage() {
  return (
    <Suspense>
      <ForgotPasswordPageInner />
    </Suspense>
  );
}
