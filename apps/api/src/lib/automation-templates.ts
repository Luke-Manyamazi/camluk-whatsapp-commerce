import type { AutomationActionType, AutomationMatchType } from "../services/automation.js";

/**
 * Ready-made automation rules. Replies may use {{business_name}}, {{phone}}, {{website}},
 * {{email}} and {{location}}, filled from the business profile; a line whose placeholders are
 * all empty is dropped. `industries` lists the industry keywords a template is recommended for
 * (matched case-insensitively against the profile's industry); "all" suits every business.
 */
export type AutomationTemplate = {
  key: string;
  name: string;
  description: string;
  keywords: string[];
  /** Defaults to "any" (whole words). "fallback" answers only when nothing else matches. */
  matchType?: AutomationMatchType;
  actionType: AutomationActionType;
  priority: number;
  responseText: string | null;
  industries: "all" | string[];
};

export const AUTOMATION_TEMPLATES: AutomationTemplate[] = [
  {
    key: "welcome",
    name: "Welcome (when nothing else matches)",
    description:
      'Greets customers whose message matches no other rule, e.g. "Hi". Stays quiet for 24 hours after your last reply, so it never talks over your team.',
    keywords: [],
    matchType: "fallback",
    actionType: "send_reply",
    priority: 0,
    responseText:
      "Hi, welcome to {{business_name}}! How can we help you today? A member of our team will reply shortly.\nCall us: {{phone}}\nWebsite: {{website}}",
    industries: "all",
  },
  {
    key: "pricing",
    name: "Pricing enquiry",
    description: "Customer asks how much something costs; reply and capture the lead.",
    keywords: ["price", "prices", "how much", "cost", "quote", "rates", "pricelist"],
    actionType: "create_lead",
    priority: 50,
    responseText:
      "Thanks for asking about prices at {{business_name}}! Tell us what you need and the quantity, and we'll send you a quote shortly.",
    industries: "all",
  },
  {
    key: "hours_location",
    name: "Opening hours & location",
    description: "Customer asks when or where the business is open.",
    keywords: [
      "open",
      "opening hours",
      "closing time",
      "where are you",
      "location",
      "address",
      "directions",
    ],
    actionType: "send_reply",
    priority: 30,
    responseText:
      "{{business_name}} is based in {{location}}.\nCall us on {{phone}} for today's opening hours.\nMore details: {{website}}",
    industries: "all",
  },
  {
    key: "human_handoff",
    name: "Talk to a person",
    description: "Customer asks for a person; hand the chat to the team.",
    keywords: ["agent", "human", "speak to someone", "call me", "manager", "complaint"],
    actionType: "human_handoff",
    priority: 90,
    responseText:
      "No problem, a member of the {{business_name}} team will reply to you here shortly.",
    industries: "all",
  },
  {
    key: "delivery",
    name: "Delivery enquiry",
    description: "Customer asks about delivery areas, times or fees.",
    keywords: ["delivery", "deliver", "transport", "shipping", "collect", "pick up"],
    actionType: "send_reply",
    priority: 40,
    responseText:
      "Yes, {{business_name}} can arrange delivery. Send us your area and what you'd like delivered, and we'll confirm the fee and time.",
    industries: [
      "retail",
      "hardware",
      "building",
      "food",
      "beverage",
      "agriculture",
      "automotive",
      "manufacturing",
      "logistics",
    ],
  },
  {
    key: "stock",
    name: "Stock availability",
    description: "Customer asks whether an item is in stock.",
    keywords: ["in stock", "available", "do you have", "do you sell", "stock"],
    actionType: "create_lead",
    priority: 45,
    responseText:
      "Let us check for you! Send the item name (and a photo if you have one) and we'll confirm availability at {{business_name}}.",
    industries: ["retail", "hardware", "building", "food", "beverage", "automotive", "agriculture"],
  },
  {
    key: "booking",
    name: "Booking or appointment",
    description: "Customer wants to book a visit, room, table or appointment.",
    keywords: ["book", "booking", "appointment", "reserve", "reservation", "availability"],
    actionType: "create_lead",
    priority: 50,
    responseText:
      "We'd love to book you in at {{business_name}}! Please share your preferred date, time and number of people.",
    industries: [
      "hospitality",
      "tourism",
      "beauty",
      "wellness",
      "healthcare",
      "professional",
      "education",
    ],
  },
  {
    key: "enrolment",
    name: "Enrolment enquiry",
    description: "Parent or student asks about admission, fees or enrolment.",
    keywords: ["enrol", "enroll", "admission", "fees", "school fees", "intake", "apply"],
    actionType: "create_lead",
    priority: 50,
    responseText:
      "Thank you for your interest in {{business_name}}. Please share the learner's name and age or grade, and our admissions team will be in touch.",
    industries: ["education"],
  },
  {
    key: "service_quote",
    name: "Service request",
    description: "Customer describes a job they need done; capture it as a lead.",
    keywords: ["repair", "install", "service", "fix", "website", "project", "consultation"],
    actionType: "create_lead",
    priority: 45,
    responseText:
      "Thanks for reaching out to {{business_name}}! Briefly describe what you need and when, and we'll get back to you with next steps.",
    industries: [
      "professional",
      "technology",
      "construction",
      "automotive",
      "real estate",
      "financial",
    ],
  },
  {
    key: "payment",
    name: "Payment methods",
    description: "Customer asks how they can pay.",
    keywords: ["pay", "payment", "ecocash", "swipe", "bank transfer", "cash", "innbucks"],
    actionType: "send_reply",
    priority: 20,
    responseText:
      "{{business_name}} accepts several payment methods. Tell us what you're buying and we'll share the payment details.",
    industries: "all",
  },
];

export type TemplateContext = {
  name: string;
  industry?: string | null;
  phone?: string | null;
  website?: string | null;
  email?: string | null;
  city?: string | null;
  country?: string | null;
};

/** Fills placeholders; lines left with an empty placeholder are dropped. */
export function renderTemplateText(text: string | null, context: TemplateContext): string | null {
  if (!text) return null;
  const values: Record<string, string> = {
    business_name: context.name,
    phone: context.phone ?? "",
    website: context.website ?? "",
    email: context.email ?? "",
    location: [context.city, context.country].filter(Boolean).join(", "),
  };
  const lines = text.split("\n").flatMap((line) => {
    let empty = false;
    const rendered = line.replace(/\{\{(\w+)\}\}/g, (_, key: string) => {
      const value = values[key] ?? "";
      if (!value) empty = true;
      return value;
    });
    return empty ? [] : [rendered];
  });
  return lines.join("\n").trim() || null;
}

export function isRecommended(template: AutomationTemplate, industry?: string | null): boolean {
  if (template.industries === "all") return true;
  const value = (industry ?? "").toLowerCase();
  return Boolean(value) && template.industries.some((word) => value.includes(word));
}
