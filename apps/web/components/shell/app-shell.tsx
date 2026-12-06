"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { AnimatePresence, motion } from "motion/react";
import { useQuery } from "@tanstack/react-query";
import {
  Bell,
  Building2,
  Check,
  ChevronDown,
  ChevronsLeft,
  ChevronsRight,
  CornerDownLeft,
  LogOut,
  Menu,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import {
  apiFetch,
  clearActiveBusinessId,
  getActiveBusinessId,
  setActiveBusinessId,
} from "@/lib/api";
import { supabase } from "@/lib/supabase";
import { DEMO_EMAIL, exitDemo, isDemoMode } from "@/lib/demo";
import { cn } from "@/lib/cn";
import { Logo, LogoMark } from "@/components/ui/logo";
import { NAV_GROUPS, isActive, platformNavGroups, type NavItem } from "./nav";

export type ShellVariant = "business" | "platform";
const VariantContext = createContext<ShellVariant>("business");

/** Navigation for the current area: the business app or the EzGro platform console. */
function useNavGroups() {
  const variant = useContext(VariantContext);
  const pathname = usePathname();
  return variant === "platform" ? platformNavGroups(pathname) : NAV_GROUPS;
}
import { ThemeToggle } from "./theme";
import { useAttentionCounts } from "./use-counts";
import { TakeTourButton, TourProvider } from "@/components/tour/tour";
import { ADMIN_TOUR, ADMIN_TOUR_ID, BUSINESS_TOUR, BUSINESS_TOUR_ID } from "@/lib/tour/steps";

type Business = { id: string; name: string; slug: string; status: string; role: string };

function useBusinesses() {
  const query = useQuery({
    queryKey: ["businesses"],
    queryFn: () => apiFetch<{ businesses: Business[] }>("/api/businesses"),
    staleTime: 5 * 60_000,
  });
  const businesses = (query.data?.businesses ?? []).filter((b) => b.status === "active");
  const stored = typeof window === "undefined" ? null : getActiveBusinessId();
  const active = businesses.find((b) => b.id === stored) ?? businesses[0] ?? null;
  useEffect(() => {
    if (active && active.id !== stored) setActiveBusinessId(active.id);
  }, [active, stored]);
  return { businesses, active };
}

function useUserEmail() {
  const [email, setEmail] = useState<string | null>(null);
  useEffect(() => {
    if (isDemoMode()) return;
    void supabase.auth.getUser().then(({ data }) => setEmail(data.user?.email ?? null));
  }, []);
  return isDemoMode() ? DEMO_EMAIL : email;
}

function useClickOutside(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) close();
    };
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && close();
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, close]);
  return ref;
}

const popover = {
  initial: { opacity: 0, y: -6, scale: 0.98 },
  animate: { opacity: 1, y: 0, scale: 1 },
  exit: { opacity: 0, y: -6, scale: 0.98 },
  transition: { duration: 0.14 },
};

// ---------------------------------------------------------------------------

function NavLink({
  item,
  collapsed,
  count,
  onNavigate,
}: {
  item: NavItem;
  collapsed: boolean;
  count: number;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const active = isActive(item, pathname);
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      data-tour={`nav:${item.href}`}
      title={collapsed ? item.label : undefined}
      className={cn(
        "group relative flex h-9 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors",
        active ? "text-fg" : "text-fg-muted hover:bg-surface-2 hover:text-fg",
        collapsed && "justify-center px-0",
      )}
    >
      {active && (
        <motion.span
          layoutId="nav-active"
          className="absolute inset-0 rounded-xl bg-brand-soft ring-1 ring-inset ring-brand/20"
          transition={{ type: "spring", stiffness: 500, damping: 40 }}
        />
      )}
      <Icon
        className={cn("relative size-[18px] shrink-0", active ? "text-brand-ink" : "")}
        strokeWidth={active ? 2.3 : 2}
      />
      {!collapsed && <span className="relative truncate">{item.label}</span>}
      {count > 0 && (
        <span
          className={cn(
            "relative ml-auto rounded-full bg-brand px-1.5 text-[10px] font-bold leading-4 text-brand-fg",
            collapsed && "absolute right-1 top-1 ml-0 size-2 p-0 text-[0px]",
          )}
        >
          {count > 99 ? "99+" : count}
        </span>
      )}
    </Link>
  );
}

function SidebarContent({
  collapsed,
  onNavigate,
}: {
  collapsed: boolean;
  onNavigate?: () => void;
}) {
  const variant = useContext(VariantContext);
  const counts = useAttentionCounts(variant === "business");
  const groups = useNavGroups();
  return (
    <nav className="scrollbar-thin flex-1 space-y-6 overflow-y-auto px-3 py-4">
      {groups.map((group) => (
        <div key={group.label}>
          {!collapsed ? (
            <p className="mb-1.5 px-3 text-[10px] font-bold uppercase tracking-[0.16em] text-fg-subtle">
              {group.label}
            </p>
          ) : (
            <div className="mx-auto mb-2 h-px w-6 bg-line" />
          )}
          <div className="space-y-0.5">
            {group.items.map((item) => (
              <NavLink
                key={item.href}
                item={item}
                collapsed={collapsed}
                count={item.count ? counts[item.count] : 0}
                onNavigate={onNavigate}
              />
            ))}
          </div>
        </div>
      ))}
    </nav>
  );
}

function EngineCard() {
  return (
    <div className="relative mx-3 mb-3 overflow-hidden rounded-2xl border border-brand/20 bg-brand-soft p-4">
      <div className="bg-gradient-brand absolute -right-6 -top-6 size-20 rounded-full opacity-30 blur-2xl" />
      <p className="relative flex items-center gap-1.5 text-sm font-semibold text-fg">
        <Sparkles className="size-4 text-brand-ink" /> AI Business Engine
      </p>
      <p className="relative mt-1 text-xs text-fg-muted">
        Find, qualify and pitch new customers, with your approval at every step.
      </p>
      <Link
        href="/engine"
        className="relative mt-3 flex h-8 items-center justify-center rounded-lg bg-brand text-xs font-semibold text-brand-fg transition hover:bg-brand-hover"
      >
        Start an objective
      </Link>
    </div>
  );
}

// ---------------------------------------------------------------------------

function BusinessMenu() {
  const { businesses, active } = useBusinesses();
  const [open, setOpen] = useState(false);
  const ref = useClickOutside(open, () => setOpen(false));
  if (!active) return null;
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        disabled={businesses.length <= 1}
        className="flex h-9 items-center gap-2 rounded-xl border border-line bg-surface px-3 text-sm font-medium text-fg transition hover:bg-surface-2 disabled:cursor-default disabled:hover:bg-surface"
      >
        <Building2 className="size-4 text-fg-subtle" />
        <span className="max-w-[120px] truncate xl:max-w-[180px]">{active.name}</span>
        {businesses.length > 1 && <ChevronDown className="size-3.5 text-fg-subtle" />}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            {...popover}
            className="absolute right-0 z-50 mt-2 w-64 rounded-2xl border border-line bg-surface p-1.5 shadow-[var(--shadow-lift)]"
          >
            <p className="px-3 py-2 text-[10px] font-bold uppercase tracking-[0.16em] text-fg-subtle">
              Businesses
            </p>
            {businesses.map((business) => (
              <button
                key={business.id}
                type="button"
                onClick={() => {
                  setActiveBusinessId(business.id);
                  window.location.reload();
                }}
                className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm text-fg hover:bg-surface-2"
              >
                <span className="truncate">{business.name}</span>
                {business.id === active.id && <Check className="size-4 text-brand-ink" />}
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Notifications() {
  const counts = useAttentionCounts();
  const [open, setOpen] = useState(false);
  const ref = useClickOutside(open, () => setOpen(false));
  const total = counts.approvals + counts.replies;
  const items = [
    counts.approvals > 0 && {
      href: "/engine/approvals",
      title: `${counts.approvals} approval${counts.approvals === 1 ? "" : "s"} waiting`,
      body: "Campaigns and actions that need your decision.",
    },
    counts.replies > 0 && {
      href: "/engine/replies",
      title: `${counts.replies} repl${counts.replies === 1 ? "y" : "ies"} to review`,
      body: "Interested or unclear replies from prospects.",
    },
  ].filter(Boolean) as Array<{ href: string; title: string; body: string }>;
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Notifications"
        className="relative flex size-9 items-center justify-center rounded-xl text-fg-muted transition hover:bg-surface-2 hover:text-fg"
      >
        <Bell className="size-[18px]" />
        {total > 0 && (
          <span className="absolute right-2 top-2 size-2 rounded-full bg-brand ring-2 ring-surface" />
        )}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            {...popover}
            className="absolute right-0 z-50 mt-2 w-80 rounded-2xl border border-line bg-surface p-1.5 shadow-[var(--shadow-lift)]"
          >
            <p className="px-3 py-2 text-sm font-semibold text-fg">Notifications</p>
            {items.length === 0 ? (
              <p className="px-3 pb-3 text-sm text-fg-muted">You&apos;re all caught up.</p>
            ) : (
              items.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setOpen(false)}
                  className="block rounded-xl px-3 py-2.5 hover:bg-surface-2"
                >
                  <p className="text-sm font-medium text-fg">{item.title}</p>
                  <p className="text-xs text-fg-muted">{item.body}</p>
                </Link>
              ))
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function UserMenu() {
  const variant = useContext(VariantContext);
  const email = useUserEmail();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const ref = useClickOutside(open, () => setOpen(false));
  const initial = (email ?? "?").slice(0, 1).toUpperCase();
  async function logout() {
    if (isDemoMode()) {
      exitDemo();
      router.push("/");
      return;
    }
    await supabase.auth.signOut();
    clearActiveBusinessId();
    router.replace(window.location.pathname.startsWith("/admin") ? "/admin/login" : "/login");
  }
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        data-tour="account"
        aria-label="Account"
        className="bg-gradient-brand flex size-9 items-center justify-center rounded-full font-display text-sm font-bold text-brand-fg ring-2 ring-surface transition hover:opacity-90"
      >
        {initial}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            {...popover}
            className="absolute right-0 z-50 mt-2 w-64 rounded-2xl border border-line bg-surface p-1.5 shadow-[var(--shadow-lift)]"
          >
            <div className="px-3 py-2">
              <p className="text-xs text-fg-subtle">Signed in as</p>
              <p className="truncate text-sm font-medium text-fg">{email ?? "…"}</p>
            </div>
            <div className="my-1 h-px bg-line" />
            {variant === "platform" ? (
              <>
                <Link
                  href="/admin/profile"
                  onClick={() => setOpen(false)}
                  className="block rounded-xl px-3 py-2 text-sm text-fg hover:bg-surface-2"
                >
                  My profile
                </Link>
                <Link
                  href="/admin/staff"
                  onClick={() => setOpen(false)}
                  className="block rounded-xl px-3 py-2 text-sm text-fg hover:bg-surface-2"
                >
                  Camluk staff
                </Link>
              </>
            ) : (
              <Link
                href="/settings"
                onClick={() => setOpen(false)}
                className="block rounded-xl px-3 py-2 text-sm text-fg hover:bg-surface-2"
              >
                Business settings
              </Link>
            )}
            <Link
              href={variant === "platform" ? "/admin/help" : "/help"}
              onClick={() => setOpen(false)}
              className="block rounded-xl px-3 py-2 text-sm text-fg hover:bg-surface-2"
            >
              Help &amp; guides
            </Link>
            <TakeTourButton
              onClick={() => setOpen(false)}
              className="block w-full rounded-xl px-3 py-2 text-left text-sm text-fg hover:bg-surface-2"
            >
              Take the tour
            </TakeTourButton>
            <div className="my-1 h-px bg-line" />
            <button
              type="button"
              onClick={() => void logout()}
              className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm text-danger hover:bg-danger/10"
            >
              <LogOut className="size-4" /> {isDemoMode() ? "Exit demo" : "Log out"}
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function CommandMenu({ open, onClose }: { open: boolean; onClose: () => void }) {
  return <AnimatePresence>{open && <CommandPalette onClose={onClose} />}</AnimatePresence>;
}

function CommandPalette({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const groups = useNavGroups();
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const results = useMemo(
    () =>
      groups
        .flatMap((group) => group.items)
        .filter((item) => item.label.toLowerCase().includes(query.trim().toLowerCase())),
    [query, groups],
  );
  function go(item: NavItem | undefined) {
    if (!item) return;
    onClose();
    router.push(item.href);
  }
  return (
    <motion.div
      className="fixed inset-0 z-[60] flex items-start justify-center bg-black/40 px-4 pt-[15vh] backdrop-blur-sm"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onMouseDown={onClose}
    >
      <motion.div
        initial={{ opacity: 0, y: -10, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: -10, scale: 0.98 }}
        transition={{ duration: 0.16 }}
        onMouseDown={(event) => event.stopPropagation()}
        className="w-full max-w-lg overflow-hidden rounded-2xl border border-line bg-surface shadow-[var(--shadow-lift)]"
      >
        <div className="flex items-center gap-3 border-b border-line px-4">
          <Search className="size-4 text-fg-subtle" />
          <input
            autoFocus
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setIndex(0);
            }}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown") setIndex((i) => Math.min(i + 1, results.length - 1));
              if (event.key === "ArrowUp") setIndex((i) => Math.max(i - 1, 0));
              if (event.key === "Enter") go(results[index]);
              if (event.key === "Escape") onClose();
            }}
            placeholder="Jump to a page…"
            className="h-12 flex-1 bg-transparent text-sm outline-none"
          />
          <kbd className="rounded-md border border-line px-1.5 text-[10px] text-fg-subtle">ESC</kbd>
        </div>
        <ul className="max-h-80 overflow-y-auto p-1.5">
          {results.length === 0 && (
            <li className="px-3 py-6 text-center text-sm text-fg-muted">No matches.</li>
          )}
          {results.map((item, i) => {
            const Icon = item.icon;
            return (
              <li key={item.href}>
                <button
                  type="button"
                  onMouseEnter={() => setIndex(i)}
                  onClick={() => go(item)}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm",
                    i === index ? "bg-brand-soft text-fg" : "text-fg-muted",
                  )}
                >
                  <Icon className={cn("size-4", i === index && "text-brand-ink")} />
                  <span className="flex-1">{item.label}</span>
                  {i === index && <CornerDownLeft className="size-3.5 text-fg-subtle" />}
                </button>
              </li>
            );
          })}
        </ul>
      </motion.div>
    </motion.div>
  );
}

// ---------------------------------------------------------------------------

const SIDEBAR_KEY = "camluk.sidebar";
const sidebarListeners = new Set<() => void>();
function readCollapsed() {
  try {
    return localStorage.getItem(SIDEBAR_KEY) === "collapsed";
  } catch {
    return false;
  }
}
function writeCollapsed(value: boolean) {
  try {
    localStorage.setItem(SIDEBAR_KEY, value ? "collapsed" : "open");
  } catch {
    // Ignore storage errors.
  }
  sidebarListeners.forEach((listener) => listener());
}
function useSidebarCollapsed() {
  return useSyncExternalStore(
    (listener) => {
      sidebarListeners.add(listener);
      return () => sidebarListeners.delete(listener);
    },
    readCollapsed,
    () => false,
  );
}

function DemoBanner() {
  const router = useRouter();
  return (
    <div className="bg-gradient-brand fixed inset-x-0 top-0 z-50 flex h-10 items-center justify-center gap-3 px-4 text-xs font-semibold text-brand-fg sm:text-sm">
      <Sparkles className="size-4 shrink-0" />
      <span className="truncate">
        You&apos;re exploring a live demo with sample data. Nothing you do here is real.
      </span>
      <Link
        href="/#contact"
        className="hidden shrink-0 rounded-lg bg-brand-fg/90 px-2.5 py-1 text-[11px] text-white transition hover:bg-brand-fg sm:inline"
      >
        Get EzGro
      </Link>
      <button
        type="button"
        onClick={() => {
          exitDemo();
          router.push("/");
        }}
        className="shrink-0 underline-offset-2 hover:underline"
      >
        Exit
      </button>
    </div>
  );
}

function PlatformCard() {
  return (
    <div className="relative mx-3 mb-3 overflow-hidden rounded-2xl border border-line bg-surface-2/70 p-4">
      <div className="bg-gradient-brand absolute -right-6 -top-6 size-20 rounded-full opacity-20 blur-2xl" />
      <p className="relative flex items-center gap-1.5 text-sm font-semibold text-fg">
        <ShieldCheck className="size-4 text-brand-ink" /> Platform control
      </p>
      <p className="relative mt-1 text-xs text-fg-muted">
        Every business is an isolated tenant with its own login. Changes here are audited.
      </p>
    </div>
  );
}

type PlatformMe = { role?: string };

function PlatformActions() {
  const me = useQuery({
    queryKey: ["platform", "me"],
    queryFn: () => apiFetch<PlatformMe>("/api/platform/me"),
    staleTime: 5 * 60_000,
    retry: false,
  });
  const role = me.data?.role?.replace(/_/g, " ");
  return (
    <>
      {role && (
        <span
          data-tour="role"
          className="hidden items-center gap-1.5 rounded-full border border-brand/25 bg-brand-soft px-3 py-1 text-xs font-semibold capitalize text-brand-ink md:flex"
        >
          <ShieldCheck className="size-3.5" /> {role}
        </span>
      )}
      <Link
        href="/admin/businesses/new"
        data-tour="primary-action"
        aria-label="Create business"
        title="Create business"
        className="hidden h-9 items-center gap-1.5 whitespace-nowrap rounded-xl bg-brand px-2.5 text-sm font-semibold text-brand-fg shadow-[var(--shadow-glow)] transition hover:bg-brand-hover sm:flex xl:px-3.5"
      >
        <Plus className="size-4" />
        <span className="hidden xl:inline">Create business</span>
      </Link>
    </>
  );
}

const subscribeNoop = () => () => {};

/** The signed-in app frame: grouped sidebar, top bar and animated page area. */
export default function AppShell({
  children,
  variant = "business",
}: {
  children: ReactNode;
  variant?: ShellVariant;
}) {
  const platform = variant === "platform";
  const home = platform ? "/admin" : "/dashboard";
  const subtitle = platform ? "Platform control centre" : "Business platform";
  const SideCard = platform ? PlatformCard : EngineCard;
  const demo = useSyncExternalStore(subscribeNoop, isDemoMode, () => false);
  const banner = demo ? <DemoBanner /> : null;
  const pathname = usePathname();
  const collapsed = useSidebarCollapsed();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setCommandOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  function toggleCollapsed() {
    writeCollapsed(!collapsed);
  }

  return (
    <VariantContext.Provider value={variant}>
      <TourProvider
        tourId={platform ? ADMIN_TOUR_ID : BUSINESS_TOUR_ID}
        steps={platform ? ADMIN_TOUR : BUSINESS_TOUR}
      >
        <div className={cn("min-h-screen bg-bg", banner ? "pt-10" : null)}>
          {banner}
          {/* Desktop sidebar */}
          <aside
            className={cn(
              "fixed inset-y-0 left-0 z-40 hidden flex-col border-r border-line bg-surface transition-[width] duration-300 lg:flex",
              banner ? "top-10" : null,
              collapsed ? "w-[76px]" : "w-[264px]",
            )}
          >
            <div
              className={cn(
                "flex h-16 items-center border-b border-line px-5",
                collapsed && "justify-center px-0",
              )}
            >
              <Link href={home}>{collapsed ? <LogoMark /> : <Logo subtitle={subtitle} />}</Link>
            </div>
            <SidebarContent collapsed={collapsed} />
            {!collapsed && <SideCard />}
            <button
              type="button"
              onClick={toggleCollapsed}
              className="flex h-11 items-center gap-2 border-t border-line px-5 text-xs font-medium text-fg-subtle transition hover:text-fg"
            >
              {collapsed ? (
                <ChevronsRight className="mx-auto size-4" />
              ) : (
                <>
                  <ChevronsLeft className="size-4" /> Collapse
                </>
              )}
            </button>
          </aside>

          {/* Mobile drawer */}
          <AnimatePresence>
            {mobileOpen && (
              <>
                <motion.div
                  className="fixed inset-0 z-40 bg-black/40 backdrop-blur-sm lg:hidden"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  onClick={() => setMobileOpen(false)}
                />
                <motion.aside
                  className="fixed inset-y-0 left-0 z-50 flex w-[280px] flex-col border-r border-line bg-surface lg:hidden"
                  initial={{ x: -300 }}
                  animate={{ x: 0 }}
                  exit={{ x: -300 }}
                  transition={{ type: "spring", stiffness: 400, damping: 40 }}
                >
                  <div className="flex h-16 items-center justify-between border-b border-line px-5">
                    <Logo subtitle={subtitle} />
                    <button
                      type="button"
                      onClick={() => setMobileOpen(false)}
                      aria-label="Close menu"
                      className="text-fg-muted"
                    >
                      <X className="size-5" />
                    </button>
                  </div>
                  <SidebarContent collapsed={false} onNavigate={() => setMobileOpen(false)} />
                  <SideCard />
                </motion.aside>
              </>
            )}
          </AnimatePresence>

          <div
            className={cn(
              "transition-[padding] duration-300",
              collapsed ? "lg:pl-[76px]" : "lg:pl-[264px]",
            )}
          >
            <header
              className={cn(
                "sticky z-30 flex h-16 items-center gap-3 border-b border-line bg-bg/80 px-4 backdrop-blur-xl md:px-8",
                banner ? "top-10" : "top-0",
              )}
            >
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                aria-label="Open menu"
                className="flex size-9 items-center justify-center rounded-xl text-fg-muted hover:bg-surface-2 lg:hidden"
              >
                <Menu className="size-5" />
              </button>
              <button
                type="button"
                onClick={() => setCommandOpen(true)}
                data-tour="search"
                className="flex h-9 w-full max-w-sm items-center gap-2 rounded-xl border border-line bg-surface px-3 text-sm text-fg-subtle transition hover:border-line-strong"
              >
                <Search className="size-4" />
                <span className="flex-1 text-left">Search…</span>
                <kbd className="hidden rounded-md border border-line px-1.5 text-[10px] sm:inline">
                  ⌘K
                </kbd>
              </button>
              <div className="ml-auto flex items-center gap-1.5">
                {platform ? (
                  <PlatformActions />
                ) : (
                  <>
                    <div className="hidden md:block" data-tour="business-switcher">
                      <BusinessMenu />
                    </div>
                    <Link
                      href="/engine"
                      data-tour="primary-action"
                      aria-label="New objective"
                      title="New objective"
                      className="hidden h-9 items-center gap-1.5 whitespace-nowrap rounded-xl bg-brand px-2.5 text-sm font-semibold text-brand-fg shadow-[var(--shadow-glow)] transition hover:bg-brand-hover sm:flex xl:px-3.5"
                    >
                      <Plus className="size-4" />
                      <span className="hidden xl:inline">New objective</span>
                    </Link>
                  </>
                )}
                <ThemeToggle />
                {!platform && (
                  <div data-tour="notifications">
                    <Notifications />
                  </div>
                )}
                <UserMenu />
              </div>
            </header>
            <AnimatePresence mode="wait">
              <motion.main
                key={pathname}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
                className="mx-auto w-full max-w-[1400px]"
              >
                {children}
              </motion.main>
            </AnimatePresence>
          </div>
          <CommandMenu open={commandOpen} onClose={() => setCommandOpen(false)} />
        </div>
      </TourProvider>
    </VariantContext.Provider>
  );
}
