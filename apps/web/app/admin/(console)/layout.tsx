import AppShell from "@/components/shell/app-shell";

/** EzGro platform console for Camluk staff: same frame as the business app, with platform navigation. */
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <AppShell variant="platform">{children}</AppShell>;
}
