import {
  Inbox,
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
