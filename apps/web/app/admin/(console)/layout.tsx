import AppShell from "@/components/shell/app-shell";

/** Camluk staff area: same frame as the business app, with platform navigation. */
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <AppShell variant="platform">{children}</AppShell>;
}
