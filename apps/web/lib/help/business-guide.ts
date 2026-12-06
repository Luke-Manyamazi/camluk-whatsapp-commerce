import {
  Bot,
  KeyRound,
  LayoutDashboard,
  MessagesSquare,
  Package,
  Rocket,
  Settings,
  Sparkles,
  Target,
} from "lucide-react";
import type { HelpGuide } from "./types";

export const BUSINESS_GUIDE: HelpGuide = {
  title: "Business owner's guide",
  description:
    "How to run your business on EzGro BusinessOS: WhatsApp conversations, leads, customers, automation and the AI Business Engine.",
  sections: [
    {
      id: "getting-started",
      title: "Getting started",
      icon: Rocket,
      intro: "Signing in, finding your way around, and who on your team can do what.",
      articles: [
        {
          id: "sign-in",
          title: "Sign in for the first time",
          summary:
            "The EzGro team sets up your workspace and sends the owner an email invite. You choose your own password from that email.",
          steps: [
            "Open the invite email from EzGro BusinessOS and click the link.",
            "Choose a password (at least 8 characters) and save it.",
            "Sign in at the business sign-in page with your email and new password.",
            "A short tour starts on your first visit. Follow it, or click Skip tour to explore on your own.",
          ],
          tips: [
            "Forgot your password? Click “Forgot your password?” on the sign-in page and we'll email you a reset link.",
            "The staff sign-in is only for Camluk Technologies employees. Business accounts always use the business sign-in.",
          ],
          link: { href: "/dashboard", label: "Go to your dashboard" },
        },
        {
          id: "find-your-way",
          title: "Find your way around",
          summary:
            "The sidebar groups everything into Sales, AI Engine and Workspace. The top bar has search, notifications and your account.",
          steps: [
            "Use the sidebar to move between pages. You can collapse it to icons for more space.",
            "Press ⌘K (Ctrl+K on Windows) or click the search box to jump to any page by name.",
            "The bell shows what needs you: campaigns waiting for approval and prospect replies to review.",
            "Switch between light and dark mode with the sun/moon button.",
            "Click your initial (top right) for settings, the tour, this guide and signing out.",
          ],
        },
        {
          id: "roles",
          title: "Roles: owner, admin and member",
          summary:
            "Everyone in your workspace has a role. It decides what they can change, not what they can see.",
          steps: [
            "Owner: everything, including turning on live outreach emails to real prospects.",
            "Admin: day-to-day management: approvals, reply wording, change requests, engine settings.",
            "Member: works conversations, leads and customers; can't approve campaigns or change settings.",
          ],
          tips: ["To add or remove team members, ask the EzGro team."],
        },
        {
          id: "restart-tour",
          title: "Take the tour again",
          summary:
            "Replay the guided tour any time from your account menu or the top of this guide.",
          steps: ["Click your initial in the top-right corner.", "Choose “Take the tour”."],
        },
      ],
    },
    {
      id: "dashboard",
      title: "Dashboard",
      icon: LayoutDashboard,
      intro: "Your business at a glance.",
      articles: [
        {
          id: "read-dashboard",
          title: "Read your dashboard",
          summary:
            "The dashboard shows today's numbers and the latest activity so you know what needs attention first.",
          steps: [
            "Check the cards at the top: conversations, customers, new leads and open requests.",
            "Look at the lead pipeline to see how many leads are at each stage.",
            "Click any recent conversation or lead to open it.",
            "Use the AI Business Engine card to start finding new customers.",
          ],
          link: { href: "/dashboard", label: "Open the dashboard" },
        },
      ],
    },
    {
      id: "conversations",
      title: "WhatsApp conversations",
      icon: MessagesSquare,
      intro:
        "Every customer who messages your WhatsApp number appears here, with the full chat history.",
      articles: [
        {
          id: "find-chat",
          title: "Find a conversation",
          summary: "Search and filter to get to the right chat quickly.",
          steps: [
            "Open Conversations from the sidebar.",
            "Type a name, phone number or email in the search box.",
            "Use the status filter to show Open, Human handoff or Closed chats.",
            "Click a conversation to open it.",
          ],
          link: { href: "/conversations", label: "Open conversations" },
        },
        {
          id: "reply",
          title: "Reply to a customer",
          summary:
            "Type a reply and it's sent to the customer's WhatsApp from your business number.",
          steps: [
            "Open the conversation.",
            "Type your message in the box at the bottom and press Send.",
            "Watch the delivery status. If a message fails, click Retry on it.",
          ],
          tips: [
            "Closed chats can't be replied to. Set the status back to Open first.",
            "WhatsApp only allows free-form replies within 24 hours of the customer's last message. Reply promptly.",
          ],
        },
        {
          id: "status",
          title: "Hand off, close and reopen chats",
          summary:
            "The status controls whether automation answers. Human handoff stops automatic replies so a person can take over.",
          steps: [
            "Open the conversation and use the status menu at the top of the chat.",
            "Choose Human Handoff when a person should answer. Automation stays silent for this chat.",
            "Choose Closed when the enquiry is finished, or Open to let automation answer again.",
          ],
        },
      ],
    },
    {
      id: "sales",
      title: "Leads and customers",
      icon: Target,
      intro: "Track every potential sale from first message to won or lost.",
      articles: [
        {
          id: "lead-sources",
          title: "Where leads come from",
          summary:
            "Leads are created automatically when a WhatsApp message matches a lead rule, and when a prospect replies “interested” to an AI campaign.",
          tips: [
            "If a WhatsApp customer already has an open lead for that service, it's reused rather than duplicated.",
          ],
        },
        {
          id: "work-lead",
          title: "Work a lead through the pipeline",
          summary:
            "Move each lead through New → Contacted → Qualified → Converted, or mark it Lost.",
          steps: [
            "Open Leads and filter by status or service.",
            "Click a lead to see the customer, service and history.",
            "Change the status as you progress, and add notes about calls, quotes and next steps.",
            "Click Update lead to save.",
          ],
          link: { href: "/leads", label: "Open leads" },
        },
        {
          id: "customers",
          title: "Keep customer records up to date",
          summary:
            "Each customer has contact details, tags, notes, conversations and leads in one place.",
          steps: [
            "Open Customers and search by name, phone or email.",
            "Click a customer, then Edit customer.",
            "Update contact details, add tags (e.g. vip, follow-up) and notes, then save.",
          ],
          link: { href: "/customers", label: "Open customers" },
        },
      ],
    },
    {
      id: "services",
      title: "Services",
      icon: Package,
      intro:
        "Your catalogue of what you sell. Leads are tagged with a service, and the AI engine matches prospects to these services.",
      articles: [
        {
          id: "add-service",
          title: "Add or edit a service",
          summary: "Keep services accurate so leads and AI pitches describe the right offer.",
          steps: [
            "Open Services and click Add Service.",
            "Enter the name, a short slug (e.g. it-support), a category and a clear description.",
            "Save. Click any service later to edit it, deactivate it, or delete it.",
          ],
          tips: [
            "Deactivate a service you've paused instead of deleting it, so past leads keep their history.",
          ],
          link: { href: "/services", label: "Open services" },
        },
      ],
    },
    {
      id: "automation",
      title: "WhatsApp automation",
      icon: Bot,
      intro:
        "The EzGro team sets up rules that answer common questions, create leads and hand chats to your team. You review them and fine-tune the wording.",
      articles: [
        {
          id: "how-rules-work",
          title: "How automation works",
          summary:
            "When a message contains a rule's keywords, the rule runs its action (reply, create a lead, hand off) and sends its reply.",
          tips: [
            "Chats in Human handoff are never answered automatically.",
            "Automation can be switched off entirely under Settings → Automation.",
          ],
          link: { href: "/automation", label: "See your automation" },
        },
        {
          id: "edit-reply",
          title: "Edit a reply's wording",
          summary:
            "Owners and admins can change what a rule says. When it's sent is managed by the EzGro team.",
          steps: [
            "Open Automation.",
            "Find the rule and click Edit wording under Customer reply.",
            "Change the text (up to 1000 characters) and click Save reply.",
          ],
          tips: ["Every edit is recorded, so the EzGro team can see who changed what and when."],
        },
        {
          id: "change-request",
          title: "Ask the EzGro team for a change",
          summary:
            "Need a new enquiry type, different keywords or a new workflow? Send a change request and track it.",
          steps: [
            "Open Automation.",
            "In “Need a change?”, describe what the assistant should do differently.",
            "Optionally pick the rule it's about, then click Send request.",
            "Follow progress under Your requests: Open, In progress, Done or Declined, with the EzGro team's reply.",
          ],
        },
      ],
    },
    {
      id: "engine",
      title: "AI Business Engine",
      icon: Sparkles,
      intro:
        "Specialist AI agents find, research, qualify and pitch new customers. Nothing is sent without your approval.",
      articles: [
        {
          id: "objective",
          title: "Start an objective",
          summary: "An objective tells the engine who you want to sell to.",
          steps: [
            "Open Objectives.",
            "Describe your ideal customer, e.g. “Find private schools in Harare that take enquiries by phone or WhatsApp”, or pick an example.",
            "Click Start objective.",
            "Open the objective to watch the agents work through research, qualification, matching and pitching on its timeline.",
          ],
          link: { href: "/engine", label: "Open objectives" },
        },
        {
          id: "prospects",
          title: "Review prospects",
          summary:
            "Prospects are businesses the engine found. Each shows what we know, the evidence behind it, contacts and status.",
          steps: [
            "Open Prospects.",
            "Expand a prospect to read the research and the evidence (website pages it cited).",
            "Check its score and the service it was matched to.",
          ],
          link: { href: "/engine/prospects", label: "Open prospects" },
        },
        {
          id: "approve",
          title: "Approve or reject a campaign",
          summary:
            "Before any email goes out, you see exactly who receives it, what it says and the sending limits.",
          steps: [
            "Open Approvals (the badge shows how many are waiting).",
            "Read the recipients, each message and the daily and total sending limits.",
            "Add an optional note, then click Approve or Reject.",
          ],
          tips: [
            "What you approve is locked: if anything changes afterwards, it needs approval again.",
            "Owners and admins can approve; some actions need the owner.",
          ],
          link: { href: "/engine/approvals", label: "Open approvals" },
        },
        {
          id: "campaigns",
          title: "Follow a campaign",
          summary: "See what was sent, delivered, bounced and replied, and pause if needed.",
          steps: [
            "Open Campaigns and click a campaign.",
            "Check Sent, Waiting, Replied, Interested, Bounced and Opted out.",
            "Click Pause sending to stop it, and Resume when you're ready.",
          ],
          link: { href: "/engine/campaigns", label: "Open campaigns" },
        },
        {
          id: "replies",
          title: "Handle replies",
          summary:
            "Replies are sorted automatically. You confirm the label, and interested replies become Sales leads.",
          steps: [
            "Open Replies (the badge shows replies to review).",
            "Read each reply and confirm or change its label: Interested, Not now, Wrong person, Not interested or Unsubscribe.",
            "Click Mark handled when you've dealt with it.",
          ],
          tips: [
            "Interested replies create a customer and lead in Sales.",
            "Unsubscribe is permanent: that address is never emailed again.",
          ],
          link: { href: "/engine/replies", label: "Open replies" },
        },
        {
          id: "engine-settings",
          title: "Set your ideal customer and sending rules",
          summary:
            "Engine settings tell the agents who is a good fit and control how and when approved emails are sent.",
          steps: [
            "Open Engine settings.",
            "Ideal customer profile: list target industries, locations and business sizes, one per line. Add need signals and disqualifiers, adjust the scoring weights and the qualification threshold, then click Save profile.",
            "Outreach: switch on “Send approved campaigns”, set the sender name and postal address shown in every email footer, and the sending hours.",
            "Keep Test mode on while you try it out: every email goes to your test inbox instead of the prospect.",
            "When you're ready, the owner turns Test mode off to email real prospects.",
          ],
          link: { href: "/engine/settings", label: "Open engine settings" },
        },
      ],
    },
    {
      id: "settings",
      title: "Settings",
      icon: Settings,
      intro: "Your business details and workspace preferences.",
      articles: [
        {
          id: "business-details",
          title: "Update business details",
          summary: "The phone, email, website and address customers see.",
          steps: [
            "Open Settings.",
            "Edit the business phone, email, website and address.",
            "Click Save settings.",
          ],
          link: { href: "/settings", label: "Open settings" },
        },
        {
          id: "whatsapp-connection",
          title: "Your WhatsApp connection",
          summary:
            "The EzGro team connects and maintains your WhatsApp Business number. Settings shows whether it's connected.",
          tips: ["If messages stop arriving, contact the EzGro team."],
        },
      ],
    },
    {
      id: "account",
      title: "Account and troubleshooting",
      icon: KeyRound,
      intro: "Password, signing out and fixes for common problems.",
      articles: [
        {
          id: "password",
          title: "Reset your password",
          summary: "Use the reset link on the sign-in page.",
          steps: [
            "Sign out, then click “Forgot your password?” on the sign-in page.",
            "Enter your email and open the reset link we send.",
            "Choose a new password.",
          ],
        },
        {
          id: "not-sending",
          title: "My approved campaign isn't sending",
          summary: "Check these in order.",
          steps: [
            "Engine settings → Outreach: “Send approved campaigns” is on.",
            "It's within your sending hours.",
            "The campaign isn't paused, and today's daily limit isn't used up.",
            "In Test mode, look in your test inbox, not the prospect's.",
          ],
        },
        {
          id: "no-auto-reply",
          title: "A customer didn't get an automatic reply",
          summary: "Automation only answers when certain conditions are met.",
          steps: [
            "Check the chat isn't in Human handoff or Closed.",
            "Check Settings → Automation is enabled.",
            "Check the message contains one of the rule's keywords (see Automation).",
            "Still stuck? Send the EzGro team a change request from Automation.",
          ],
        },
      ],
    },
  ],
};
