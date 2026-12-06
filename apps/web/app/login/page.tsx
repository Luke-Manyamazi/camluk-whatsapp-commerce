"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import AuthLayout from "@/components/auth/auth-layout";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { exitDemo } from "@/lib/demo";

const API_URL = (
  process.env.NEXT_PUBLIC_API_URL || "https://camluk-whatsapp-commerce-api.onrender.com"
).replace(/\/$/, "");

type PlatformMe = { userId: string; role: "super_admin" | "support_admin" };

export default function LoginPage() {
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setLoading(true);
    setError("");
    // A real sign-in always leaves the sample-data demo.
    exitDemo();

    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (error) {
      setError(error.message);
      setLoading(false);
      return;
    }

    const token = data.session?.access_token;

    if (!token) {
      setError("Authentication succeeded, but no access token was returned.");
      setLoading(false);
      return;
    }

    const headers = { Authorization: `Bearer ${token}` };

    // Platform admins are authenticated independently of business membership.
    // Check this first so a platform admin is taken to /admin instead of the
    // business workspace.
    const platformResponse = await fetch(`${API_URL}/api/platform/me`, { headers });

    if (platformResponse.ok) {
      const platformUser = (await platformResponse.json()) as PlatformMe;
      if (platformUser.role === "super_admin" || platformUser.role === "support_admin") {
        router.replace("/admin");
        router.refresh();
        return;
      }
    }

    // Normal business users still authenticate through business membership.
    const response = await fetch(`${API_URL}/api/auth/test`, { headers });
    const result = await response.json();

    if (!response.ok) {
      setError(result?.message || "Authentication succeeded, but the API rejected the token.");
      await supabase.auth.signOut();
      setLoading(false);
      return;
    }

    router.replace("/dashboard");
    router.refresh();
  }

  return (
    <AuthLayout>
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-fg">Welcome back</h1>
        <p className="mt-2 text-sm text-fg-muted">Sign in to your Camluk workspace.</p>
      </div>

      <form onSubmit={handleLogin} className="space-y-5">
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

        <div>
          <label htmlFor="password" className="mb-2 block text-sm font-medium text-fg-soft">
            Password
          </label>
          <input
            id="password"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
            autoComplete="current-password"
            className="h-12 w-full rounded-xl border border-line-strong bg-surface px-4 text-fg outline-none transition focus:border-brand focus:ring-4 focus:ring-brand/15"
            placeholder="••••••••"
          />
        </div>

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
          {loading ? "Signing in..." : "Sign in"}
        </button>
      </form>

      <div className="mt-5 text-center">
        <Link
          href="/forgot-password"
          className="text-sm text-fg-muted underline-offset-4 hover:text-fg hover:underline"
        >
          Forgot your password?
        </Link>
      </div>
      <p className="mt-8 rounded-2xl border border-line bg-surface-2/60 p-4 text-center text-sm text-fg-muted">
        New to Camluk?{" "}
        <Link href="/demo" className="font-semibold text-brand-ink hover:underline">
          Try the live demo
        </Link>{" "}
        or{" "}
        <Link href="/#contact" className="font-semibold text-brand-ink hover:underline">
          talk to us
        </Link>
        .
      </p>
    </AuthLayout>
  );
}
