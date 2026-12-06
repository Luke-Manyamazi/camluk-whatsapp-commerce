import {
  Building2,
  ClipboardCheck,
  Inbox,
  LayoutGrid,
  Rocket,
  ShieldAlert,
  UserCog,
  Wrench,
} from "lucide-react";
import type { HelpGuide } from "./types";

export const ADMIN_GUIDE: HelpGuide = {
  title: "EzGro staff guide",
  description:
    "How to run the platform: onboard businesses, configure WhatsApp and automation, handle change requests and manage staff.",
  sections: [
    {
      id: "getting-started",
      title: "Getting started",
      icon: Rocket,
      intro: "Your staff account, access levels and finding your way around.",
      articles: [
        {
          id: "sign-in",
          title: "Sign in as staff",
          summary:
            "Staff use the platform sign-in at /admin/login, separate from the business sign-in. Staff accounts always use a Camluk email address.",
          steps: [
            "Open the invite email from EzGro BusinessOS, set your password, and you'll land on the staff sign-in.",
            "Sign in at /admin/login with your @camluk.co.zw email.",
            "A short tour runs on your first visit. Follow it or click Skip tour.",
          ],
          tips: [
            "A staff login can't own or join a business. Use a separate email for any business account.",
            "Forgot your password? Use “Forgot your password?” on the staff sign-in.",
          ],
        },
        {
          id: "access-levels",
          title: "Super admin vs support admin",
          summary: "Your access level is shown in the top bar and on My profile.",
          steps: [
            "Super admin: everything, including inviting and removing staff and permanently deleting businesses.",
            "Support admin: businesses, onboarding and configuration; can't manage staff or permanently delete.",
          ],
        },
        {
          id: "navigate",
          title: "Find your way around",
          summary:
            "The sidebar has Platform pages and Team pages. Inside a business, a “This business” group appears.",
          steps: [
            "Press ⌘K (Ctrl+K) to jump to any page.",
            "Use Create business in the top bar to onboard a new customer.",
            "Click your initial for My profile, Camluk staff, the tour and signing out.",
          ],
          tips: ["Every change you make on the platform is recorded in the audit log."],
        },
      ],
    },
    {
      id: "overview",
      title: "Platform overview",
      icon: LayoutGrid,
      intro: "The health of every business on EzGro BusinessOS.",
      articles: [
        {
          id: "read-overview",
          title: "Read the overview",
          summary:
            "Totals across all businesses, tenant health, the most active businesses, and anything waiting on us.",
          steps: [
            "Check the totals: businesses, members, customers and conversations.",
            "Tenant health shows how many businesses are active, suspended or archived.",
            "If businesses have sent automation change requests, a card lists them. Click one to open that business's configuration.",
          ],
          link: { href: "/admin", label: "Open the overview" },
        },
        {
          id: "find-business",
          title: "Find a business",
          summary: "Search and filter every tenant.",
          steps: [
            "Open Businesses.",
            "Filter by status (active, suspended, archived) or search by name or slug.",
            "Click Manage to open a business.",
          ],
          link: { href: "/admin/businesses", label: "Open businesses" },
        },
      ],
    },
    {
      id: "onboarding",
      title: "Onboard a new business",
      icon: Building2,
      intro: "From signed contract to a live WhatsApp assistant.",
      articles: [
        {
          id: "create",
          title: "1. Create the business",
          summary:
            "Creates an isolated workspace, its business profile and the owner's login in one step.",
          steps: [
            "Click Create business.",
            "Enter the business name; the slug fills itself in (lowercase, hyphens).",
            "Fill in the business profile: industry, what the business does and for whom, city, country, phone, email, website, timezone and currency. The AI engine uses this to find and pitch the right customers.",
            "Enter the owner's name and email. Choose “Email an invite” so they set their own password, or “Set a password” to give it to them yourself.",
            "Click Create business. You're taken to its onboarding checklist.",
          ],
          tips: [
            "Use the owner's own business email, never a Camluk staff address.",
            "Invite emails are rate-limited by the email provider; if one doesn't arrive, check spam, then try again later.",
          ],
          link: { href: "/admin/businesses/new", label: "Create a business" },
        },
        {
          id: "checklist",
          title: "2. Work through the onboarding checklist",
          summary:
            "Onboarding tracks the steps to hand over a working business. Some tick themselves off.",
          steps: [
            "Confirm business details and the workspace.",
            "Add at least one service (the business owner can do this in their app).",
            "Connect WhatsApp and add automation (see Configuration). These tick off automatically.",
            "Run a final verification, then hand over to the owner.",
          ],
        },
        {
          id: "profile",
          title: "Keep the business profile complete",
          summary:
            "The profile badge shows how many of the four key fields are filled: industry, description, city and country.",
          steps: [
            "Open the business's Overview.",
            "In Business profile, click Edit profile.",
            "Complete the fields and click Save profile.",
          ],
        },
      ],
    },
    {
      id: "configuration",
      title: "Configuration: WhatsApp and automation",
      icon: Wrench,
      intro:
        "Rules and WhatsApp channels are managed by us, the EzGro team. Businesses can only edit reply wording and send change requests.",
      articles: [
        {
          id: "templates",
          title: "Add rules from templates",
          summary:
            "Ready-made rules recommended for the business's industry, with replies filled in from its profile.",
          steps: [
            "Open the business, then Configuration.",
            "Click Start from templates. Recommended templates are pre-selected.",
            "Read each reply preview, adjust the selection, and click Add rules.",
            "Edit any rule afterwards to fine-tune keywords or wording.",
          ],
        },
        {
          id: "rules",
          title: "Create and edit automation rules",
          summary:
            "A rule has keywords, an action (send a reply, create a lead, hand off to a person…) and an optional reply. Any rule with reply text sends it.",
          steps: [
            "In Configuration, fill in Add automation: name, priority, description, keywords (comma-separated), action and reply.",
            "Click Create automation.",
            "Use Edit, Pause/Enable and Delete on existing rules.",
          ],
          tips: [
            "Higher priority rules are checked first.",
            "Keep a “Talk to a person” rule so customers can always reach a human.",
          ],
        },
        {
          id: "history",
          title: "Check the change history",
          summary:
            "Every rule change, by the EzGro team or the business, with who, when and what changed.",
          steps: [
            "Scroll to Change history in Configuration.",
            "Orange dots are EzGro team changes; purple dots are business edits.",
            "Click Show changes to see before and after values.",
          ],
        },
        {
          id: "whatsapp",
          title: "Connect a WhatsApp number",
          summary:
            "Links the business's WhatsApp Business number so messages reach EzGro and replies go out.",
          steps: [
            "In Configuration → WhatsApp channels, enter a name, the WhatsApp Business Account ID and the Phone Number ID from Meta.",
            "Enter the access token and the verify token, then save.",
            "Use Deactivate or Activate to stop or start a channel.",
          ],
          tips: [
            "Tokens are stored encrypted and can't be viewed again. When editing, leave them blank to keep the current ones.",
          ],
        },
      ],
    },
    {
      id: "requests",
      title: "Change requests",
      icon: Inbox,
      intro: "Businesses ask us for automation changes from their Automation page.",
      articles: [
        {
          id: "handle-request",
          title: "Handle a change request",
          summary:
            "Waiting requests show on the overview and at the top of that business's Configuration page.",
          steps: [
            "Open the request from the overview card, or go to the business's Configuration.",
            "Click Start to show the business you're working on it.",
            "Make the change (edit a rule, add a template, etc.).",
            "Write a short reply for the business and click Mark done, or Decline with the reason.",
          ],
          tips: ["Your reply appears on the business's Automation page."],
        },
      ],
    },
    {
      id: "lifecycle",
      title: "Suspend, archive and delete",
      icon: ShieldAlert,
      intro: "Controls that affect a whole business. Use with care.",
      articles: [
        {
          id: "suspend",
          title: "Suspend or reactivate a business",
          summary: "Temporarily stops a business using the platform. Its data is kept.",
          steps: [
            "Open the business's Overview.",
            "Under Lifecycle, click Suspend business and confirm.",
            "Click Reactivate business to restore access.",
          ],
        },
        {
          id: "archive",
          title: "Archive a business",
          summary:
            "For a business that has left. It's hidden from normal use and its data is kept.",
          steps: ["Open the business's Overview.", "In the Danger zone, click Archive business."],
        },
        {
          id: "delete",
          title: "Permanently delete a business",
          summary:
            "Super admins only. Removes everything: customers, leads, conversations, automation, AI history and member access.",
          steps: [
            "Archive the business first.",
            "In the Danger zone, click Delete permanently.",
            "Type the business slug to confirm, then click Delete.",
          ],
          tips: [
            "This can't be undone. A record of the deletion is kept in the platform audit log.",
          ],
        },
      ],
    },
    {
      id: "team",
      title: "Staff and your profile",
      icon: UserCog,
      intro: "Who can sign in to the platform.",
      articles: [
        {
          id: "invite-staff",
          title: "Invite a staff member",
          summary:
            "Super admins only. Staff must use a Camluk email address; Gmail and other personal emails are refused.",
          steps: [
            "Open Camluk staff.",
            "Enter their full name and @camluk.co.zw email.",
            "Choose Support admin or Super admin, then click Send invite.",
            "They set their password from the email and sign in at /admin/login. Use Resend if the invite expired.",
          ],
          link: { href: "/admin/staff", label: "Open Camluk staff" },
        },
        {
          id: "change-staff",
          title: "Change access or remove someone",
          summary: "Adjust a role, or end someone's access when they leave.",
          steps: [
            "Open Camluk staff.",
            "Use the role menu next to a person to change their access.",
            "Click Remove, then Remove access to end their access and block their login.",
          ],
          tips: [
            "You can't change or remove yourself, and there's always at least one super admin.",
            "Removed staff stay in the audit log so past actions remain attributable.",
          ],
        },
        {
          id: "my-profile",
          title: "Update your profile and password",
          summary: "Your name appears in change history and to other staff.",
          steps: [
            "Open My profile.",
            "Edit your name and click Save name.",
            "Enter and confirm a new password, then click Update password.",
          ],
          link: { href: "/admin/profile", label: "Open My profile" },
        },
      ],
    },
    {
      id: "checklist",
      title: "Go-live checklist",
      icon: ClipboardCheck,
      intro: "Run through this before telling a business they're live.",
      articles: [
        {
          id: "go-live",
          title: "Before a business goes live",
          summary: "A quick end-to-end check.",
          steps: [
            "Business profile complete (4 of 4 key fields).",
            "At least one active service.",
            "WhatsApp channel active, and a test message from your phone appears in their Conversations.",
            "Automation rules in place, including Talk to a person, and the test message got the right reply.",
            "Owner has signed in at /login.",
            "Onboarding checklist complete.",
          ],
        },
      ],
    },
  ],
};
