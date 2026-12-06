import { Suspense } from "react";
import Link from "next/link";
import AuthLayout from "@/components/auth/auth-layout";
import SignInForm from "@/components/auth/sign-in-form";

export default function LoginPage() {
  return (
    <AuthLayout>
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-fg">Welcome back</h1>
        <p className="mt-2 text-sm text-fg-muted">Sign in to your business workspace.</p>
      </div>
      <Suspense>
        <SignInForm portal="business" />
      </Suspense>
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
