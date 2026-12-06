import type { TourStep } from "@/components/tour/tour";

/** Bump the version suffix to show a tour again to everyone after a big change. */
export const BUSINESS_TOUR_ID = "business-v1";
export const ADMIN_TOUR_ID = "admin-v1";

export const BUSINESS_TOUR: TourStep[] = [
  {
    id: "welcome",
    title: "Welcome to EzGro BusinessOS",
    body: "Take a two-minute tour of where everything is: WhatsApp sales, automation and the AI Business Engine. You can skip it and come back any time from your account menu.",
  },
  {
    id: "dashboard",
    route: "/dashboard",
    target: "nav:/dashboard",
    title: "Your dashboard",
    body: "Start here each day: new conversations, new leads and what needs attention, at a glance.",
  },
  {
    id: "conversations",
    route: "/conversations",
    target: "nav:/conversations",
    title: "WhatsApp conversations",
    body: "Every customer who messages your WhatsApp number appears here. Open a chat to reply, hand it to a person, or close it.",
  },
  {
    id: "leads",
    route: "/leads",
    target: "nav:/leads",
    title: "Leads",
    body: "Potential sales from WhatsApp and from interested AI-campaign replies. Move each one from New to Converted, with notes.",
  },
  {
    id: "customers",
    route: "/customers",
    target: "nav:/customers",
    title: "Customers",
    body: "One record per customer: contact details, tags, notes, conversations and leads.",
  },
  {
    id: "services",
    route: "/services",
    target: "nav:/services",
    title: "Services",
    body: "Your catalogue. Leads are tagged with a service and the AI engine matches prospects to these, so keep it accurate.",
  },
  {
    id: "automation",
    route: "/automation",
    target: "nav:/automation",
    title: "Automation",
    body: "The rules that answer common WhatsApp questions and create leads. Fine-tune reply wording here, or ask the Camluk team for changes.",
  },
  {
    id: "engine",
    route: "/engine",
    target: "nav:/engine",
    title: "AI Business Engine",
    body: "Describe who you want to sell to. Specialist agents find, research, qualify and pitch them for you.",
  },
  {
    id: "approvals",
    route: "/engine/approvals",
    target: "nav:/engine/approvals",
    title: "Approvals",
    body: "Nothing is sent without you. Review exactly who gets which email, then approve or reject.",
  },
  {
    id: "replies",
    route: "/engine/replies",
    target: "nav:/engine/replies",
    title: "Replies",
    body: "Prospect replies are sorted for you. Confirm them; interested replies become leads automatically.",
  },
  {
    id: "engine-settings",
    route: "/engine/settings",
    target: "nav:/engine/settings",
    title: "Engine settings",
    body: "Tell the AI who your ideal customer is, and control sending: test mode, sender details and sending hours.",
  },
  {
    id: "search",
    target: "search",
    title: "Jump anywhere",
    body: "Press ⌘K (Ctrl+K) to open any page by name. The sun/moon button switches light and dark mode.",
  },
  {
    id: "notifications",
    target: "notifications",
    title: "Notifications",
    body: "The bell tells you when campaigns are waiting for approval and when prospects reply.",
  },
  {
    id: "account",
    target: "account",
    title: "Your account",
    body: "Settings, this tour, the help guide and signing out live here.",
  },
  {
    id: "help",
    route: "/help",
    target: "nav:/help",
    title: "Help & guides",
    body: "Step-by-step guides for everything in EzGro BusinessOS. You're all set. Enjoy growing your business!",
  },
];

export const ADMIN_TOUR: TourStep[] = [
  {
    id: "welcome",
    title: "Welcome to the EzGro platform console",
    body: "This is where Camluk staff onboard and run every business on EzGro BusinessOS. A quick tour shows you around. Skip it any time.",
  },
  {
    id: "overview",
    route: "/admin",
    target: "nav:/admin",
    title: "Platform overview",
    body: "Totals across every business, tenant health, the most active businesses, and change requests waiting on us.",
  },
  {
    id: "businesses",
    route: "/admin/businesses",
    target: "nav:/admin/businesses",
    title: "Businesses",
    body: "Every tenant. Filter by status, search, and click Manage to open one. Inside a business you'll find its Overview, Configuration and Onboarding.",
  },
  {
    id: "create",
    target: "primary-action",
    title: "Create a business",
    body: "Onboard a new customer: the workspace, its business profile for the AI engine, and an email invite for the owner in one step.",
  },
  {
    id: "configuration",
    title: "Configuration is ours",
    body: "In each business's Configuration you add automation rules (start from industry templates), connect WhatsApp, answer change requests and see the full change history.",
  },
  {
    id: "staff",
    route: "/admin/staff",
    target: "nav:/admin/staff",
    title: "Camluk staff",
    body: "Super admins invite colleagues with their @camluk.co.zw email, set their access, and remove access when someone leaves.",
  },
  {
    id: "profile",
    route: "/admin/profile",
    target: "nav:/admin/profile",
    title: "My profile",
    body: "Your name, access level and password.",
  },
  {
    id: "role",
    target: "role",
    title: "Your access level",
    body: "Always visible here. Super admins can manage staff and permanently delete businesses; support admins can't.",
  },
  {
    id: "help",
    route: "/admin/help",
    target: "nav:/admin/help",
    title: "Staff guide",
    body: "How to do everything on the platform, including a go-live checklist. That's the tour. Welcome aboard!",
  },
];
