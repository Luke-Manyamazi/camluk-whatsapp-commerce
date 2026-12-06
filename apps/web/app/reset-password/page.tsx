"use client";

import { FormEvent, useEffect, useState, Suspense } from "react";
import Link from "next/link";
import AuthLayout from "@/components/auth/auth-layout";
import { useRouter, useSearchParams } from "next/navigation";
import { supabase } from "@/lib/supabase";

const MIN_PASSWORD_LENGTH = 12;

function ResetPasswordPageInner() {
  const staff = useSearchParams().get("portal") === "staff";
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function checkRecoverySession() {
      const { data } = await supabase.auth.getSession();
      if (!active) return;
      setReady(Boolean(data.session));
    }

    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;

      if (event === "PASSWORD_RECOVERY") {
        setReady(Boolean(session));
      }
    });

    void checkRecoverySession();

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");

    if (password.length < MIN_PASSWORD_LENGTH) {
      setError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
      return;
    }

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setLoading(true);

    const { error: updateError } = await supabase.auth.updateUser({
      password,
    });

    if (updateError) {
      setError(updateError.message);
      setLoading(false);
      return;
    }

    await supabase.auth.signOut();
    setMessage("Your password has been updated. You can now sign in with your new password.");
    setPassword("");
    setConfirmPassword("");
    setLoading(false);
  }

  if (!ready) {
    return (
      <AuthLayout variant={staff ? "staff" : "business"}>
        <h1 className="text-3xl font-bold text-fg">Password reset</h1>
        <p className="mt-2 text-sm text-fg-muted">
          This reset link is invalid, expired, or has already been used.
        </p>
        <Link
          href="/forgot-password"
          className="mt-6 inline-block text-sm text-fg-soft underline-offset-4 hover:text-fg hover:underline"
        >
          Request a new reset link
        </Link>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout variant={staff ? "staff" : "business"}>
      <h1 className="text-3xl font-bold text-fg">Choose a new password</h1>
      <p className="mt-2 text-sm text-fg-muted">
        Use a strong password you do not reuse on another service.
      </p>

      <form onSubmit={handleSubmit} className="mt-6 space-y-5">
        <div>
          <label htmlFor="password" className="mb-2 block text-sm font-medium text-fg-soft">
            New password
          </label>
          <input
            id="password"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
            minLength={MIN_PASSWORD_LENGTH}
            autoComplete="new-password"
            className="h-12 w-full rounded-xl border border-line-strong bg-surface px-4 text-fg outline-none transition focus:border-brand focus:ring-4 focus:ring-brand/15"
          />
          <p className="mt-2 text-xs text-fg-subtle">At least {MIN_PASSWORD_LENGTH} characters.</p>
        </div>

        <div>
          <label htmlFor="confirm-password" className="mb-2 block text-sm font-medium text-fg-soft">
            Confirm password
          </label>
          <input
            id="confirm-password"
            type="password"
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            required
            minLength={MIN_PASSWORD_LENGTH}
            autoComplete="new-password"
            className="h-12 w-full rounded-xl border border-line-strong bg-surface px-4 text-fg outline-none transition focus:border-brand focus:ring-4 focus:ring-brand/15"
          />
        </div>

        {error && (
          <div className="rounded-lg border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger">
            {error}
          </div>
        )}

        {message && (
          <div className="rounded-lg border border-success/30 bg-success/10 px-4 py-3 text-sm text-success">
            {message}
          </div>
        )}

        {message ? (
          <button
            type="button"
            onClick={() => router.replace(staff ? "/admin/login" : "/login")}
            className="h-12 w-full rounded-xl bg-brand font-semibold shadow-[var(--shadow-glow)] text-brand-fg transition hover:bg-brand-hover"
          >
            Return to sign in
          </button>
        ) : (
          <button
            type="submit"
            disabled={loading}
            className="h-12 w-full rounded-xl bg-brand font-semibold shadow-[var(--shadow-glow)] text-brand-fg transition hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? "Updating..." : "Update password"}
          </button>
        )}
      </form>
    </AuthLayout>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense>
      <ResetPasswordPageInner />
    </Suspense>
  );
}
