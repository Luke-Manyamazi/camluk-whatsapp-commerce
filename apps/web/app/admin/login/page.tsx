import { Suspense } from "react";
import type { Metadata } from "next";
import AuthLayout from "@/components/auth/auth-layout";
import SignInForm from "@/components/auth/sign-in-form";
import { CompanyLink } from "@/components/ui/logo";

export const metadata: Metadata = {
  title: "Staff sign-in · EzGro platform console",
  robots: { index: false, follow: false },
};

export default function StaffLoginPage() {
  return (
    <AuthLayout variant="staff">
      <div className="mb-8">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-fg-subtle">
          Camluk staff
        </p>
        <h1 className="mt-2 text-3xl font-bold text-fg">Platform sign-in</h1>
        <p className="mt-2 text-sm text-fg-muted">
          For <CompanyLink /> administrators and support. Business owners sign in at the business
          app.
        </p>
      </div>
      <Suspense>
        <SignInForm portal="platform" />
      </Suspense>
    </AuthLayout>
  );
}
