import {
  Activity,
  LifeBuoy,
  CircleUser,
  UserCog,
  Building2,
  ClipboardCheck,
  Inbox,
  LayoutGrid,
  PlusCircle,
  Wrench,
  LayoutDashboard,
  MessagesSquare,
  Package,
  Radar,
  Send,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Target,
  Users,
  Workflow,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  /** Key for a live count shown as a badge. */
  count?: "approvals" | "replies";
  /** Extra path prefixes that mark this item active. */
  matches?: string[];
  exact?: boolean;
}

export const NAV_GROUPS: Array<{ label: string; items: NavItem[] }> = [
  {
    label: "Overview",
    items: [{ label: "Dashboard", href: "/dashboard", icon: LayoutDashboard }],
  },
  {
    label: "Sales",
    items: [
      { label: "Conversations", href: "/conversations", icon: MessagesSquare },
      { label: "Leads", href: "/leads", icon: Target },
      { label: "Customers", href: "/customers", icon: Users },
      { label: "Services", href: "/services", icon: Package },
      { label: "Automation", href: "/automation", icon: Workflow },
    ],
  },
  {
    label: "AI Engine",
    items: [
      {
        label: "Objectives",
        href: "/engine",
        icon: Sparkles,
        exact: true,
        matches: ["/engine/objectives"],
      },
      { label: "Prospects", href: "/engine/prospects", icon: Radar },
      { label: "Campaigns", href: "/engine/campaigns", icon: Send },
      { label: "Replies", href: "/engine/replies", icon: Inbox, count: "replies" },
      { label: "Approvals", href: "/engine/approvals", icon: ShieldCheck, count: "approvals" },
    ],
  },
  {
    label: "Workspace",
    items: [
      { label: "Engine settings", href: "/engine/settings", icon: SlidersHorizontal },
      { label: "Settings", href: "/settings", icon: Settings },
      { label: "Help & guides", href: "/help", icon: LifeBuoy },
    ],
  },
];

export function isActive(item: NavItem, pathname: string): boolean {
  if (
    item.exact
      ? pathname === item.href
      : pathname === item.href || pathname.startsWith(`${item.href}/`)
  ) {
    return true;
  }
  return (item.matches ?? []).some((prefix) => pathname.startsWith(prefix));
}

export const ALL_NAV_ITEMS = NAV_GROUPS.flatMap((group) => group.items);

// ---------------------------------------------------------------------------
// Platform (Camluk staff) navigation

const PLATFORM_BASE: Array<{ label: string; items: NavItem[] }> = [
  {
    label: "Platform",
    items: [
      { label: "Overview", href: "/admin", icon: LayoutGrid, exact: true },
      { label: "Businesses", href: "/admin/businesses", icon: Building2, exact: true },
      { label: "Create business", href: "/admin/businesses/new", icon: PlusCircle, exact: true },
    ],
  },
  {
    label: "Team",
    items: [
      { label: "Camluk staff", href: "/admin/staff", icon: UserCog, exact: true },
      { label: "My profile", href: "/admin/profile", icon: CircleUser, exact: true },
      { label: "Staff guide", href: "/admin/help", icon: LifeBuoy, exact: true },
    ],
  },
];

const BUSINESS_ID = /^\/admin\/businesses\/([0-9a-f-]{36})(?:\/|$)/i;

/** Platform navigation; inside a business it adds that business's own pages. */
export function platformNavGroups(pathname: string): Array<{ label: string; items: NavItem[] }> {
  const match = pathname.match(BUSINESS_ID);
  if (!match) return PLATFORM_BASE;
  const base = `/admin/businesses/${match[1]}`;
  return [
    ...PLATFORM_BASE,
    {
      label: "This business",
      items: [
        { label: "Business overview", href: base, icon: Activity, exact: true },
        { label: "Configuration", href: `${base}/configuration`, icon: Wrench, exact: true },
        { label: "Onboarding", href: `${base}/onboarding`, icon: ClipboardCheck, exact: true },
      ],
    },
  ];
}
