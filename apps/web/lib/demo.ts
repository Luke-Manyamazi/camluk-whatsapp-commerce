/**
 * Demo mode: the real app running on sample data, with no login and no network calls.
 * Visitors enter it from /demo; every apiFetch is answered here from an in-memory store,
 * so clicking around (approving a campaign, reviewing a reply, sending a message) works
 * and resets on reload. Nothing here can reach a real business's data.
 */

const FLAG = "camluk.demo";

export function isDemoMode(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.sessionStorage.getItem(FLAG) === "1";
  } catch {
    return false;
  }
}

export function enterDemo(): void {
  try {
    window.sessionStorage.setItem(FLAG, "1");
    window.localStorage.setItem("camluk.activeBusinessId", BUSINESS_ID);
  } catch {
    // Storage unavailable: demo cannot persist across navigation.
  }
}

export function exitDemo(): void {
  try {
    window.sessionStorage.removeItem(FLAG);
    window.localStorage.removeItem("camluk.activeBusinessId");
  } catch {
    // Ignore.
  }
}

export const DEMO_EMAIL = "demo@camluk.co.za";

// ---------------------------------------------------------------------------
// Sample data (dates are relative to now so the demo always looks current)

const BUSINESS_ID = "d0000000-0000-4000-8000-000000000001";
const now = Date.now();
const ago = (minutes: number) => new Date(now - minutes * 60_000).toISOString();
const days = (d: number, minutes = 0) => ago(d * 1440 + minutes);
// Real-shaped UUIDs (8-4-4-4-12), so ID-based routing behaves as it does with live data.
const uid = (prefix: string, n: number) =>
  `${prefix}${String(n).padStart(8 - prefix.length, "0")}-0000-4000-8000-${String(n).padStart(12, "0")}`;

const people = [
  ["Tendai Moyo", "+263 77 214 5521", "tendai@moyobuilders.co.zw"],
  ["Rumbi Chikore", "+263 71 330 9087", "rumbi.c@gmail.com"],
  ["Farai Ncube", "+263 78 902 1145", "farai@ncubeplumbing.co.zw"],
  ["Nyasha Mutasa", "+263 77 455 7810", "nyasha.mutasa@outlook.com"],
  ["Blessing Sibanda", "+263 73 118 2290", "blessing@sibandaroofing.co.zw"],
  ["Chipo Dube", "+263 77 661 0432", "chipo.dube@gmail.com"],
  ["Kudakwashe Banda", "+263 71 774 3318", "kuda@bandacontractors.co.zw"],
  ["Tatenda Marufu", "+263 78 223 6654", "tatenda.m@yahoo.com"],
  ["Simba Chari", "+263 77 889 2201", "simba@charisolar.co.zw"],
  ["Ruvimbo Zhou", "+263 73 505 7766", "ruvimbo.zhou@gmail.com"],
] as const;

const services = [
  {
    id: uid("5e", 1),
    name: "Cement & building materials",
    category: "general",
    description: "Cement, bricks, river sand and quarry stone, delivered across Harare.",
    active: true,
  },
  {
    id: uid("5e", 2),
    name: "Plumbing supplies",
    category: "general",
    description: "PVC and copper pipes, fittings, geysers and sanitaryware.",
    active: true,
  },
  {
    id: uid("5e", 3),
    name: "Solar backup kits",
    category: "general",
    description: "Inverters, lithium batteries and panels sized for homes and small shops.",
    active: true,
  },
  {
    id: uid("5e", 4),
    name: "Tool hire",
    category: "general",
    description: "Concrete mixers, compactors and scaffolding by the day or week.",
    active: true,
  },
  {
    id: uid("5e", 5),
    name: "Same-day delivery",
    category: "general",
    description: "Truck delivery within 30 km of our Msasa yard.",
    active: false,
  },
];

const statuses = [
  "open",
  "open",
  "human-handoff",
  "open",
  "closed",
  "open",
  "closed",
  "open",
  "human-handoff",
  "open",
] as const;
const lastMessages = [
  "Can you deliver 40 bags of cement to Borrowdale tomorrow?",
  "Do you have 110mm PVC pipes in stock?",
  "I'd like a quote for a 5kVA solar kit please",
  "What time do you close on Saturday?",
  "Thanks, payment sent via EcoCash ✅",
  "Is the concrete mixer available this weekend?",
  "Order received, thank you!",
  "How much for a load of river sand?",
  "Can someone call me about a bulk order for our school?",
  "Do you stock 200L geysers?",
];

const customers = people.map(([name, phone, email], i) => ({
  id: uid("c0", i + 1),
  name,
  phone,
  email,
  tags: i % 3 === 0 ? ["contractor", "repeat"] : i % 3 === 1 ? ["retail"] : ["solar"],
  notes: i === 0 ? "Prefers deliveries before 9am. Pays on account." : "",
  created_at: days(40 - i * 3),
  updated_at: ago(i * 47 + 12),
}));

const conversations = customers.map((c, i) => ({
  id: uid("cc", i + 1),
  customerId: c.id,
  customerName: c.name,
  phone: c.phone,
  email: c.email,
  tags: c.tags,
  notes: c.notes,
  lastMessage: lastMessages[i],
  status: statuses[i] as "open" | "closed" | "human-handoff",
  updatedAt: ago(i * 47 + 12),
  channel: { id: "wa-1", name: "Main line", phoneNumberId: "102938475610" },
  unreadCount: i < 3 ? 3 - i : 0,
  inboxReadAt: null,
}));

type DemoMessage = {
  id: string;
  conversationId: string;
  direction: "inbound" | "outbound";
  content: string;
  createdAt: string;
  deliveryStatus?: "sent" | "delivered" | "read" | null;
};
const messages: Record<string, DemoMessage[]> = Object.fromEntries(
  conversations.map((c, i) => [
    c.id,
    [
      {
        id: `${c.id}-1`,
        conversationId: c.id,
        direction: "inbound",
        content: "Hi Savanna 👋",
        createdAt: ago(i * 47 + 40),
      },
      {
        id: `${c.id}-2`,
        conversationId: c.id,
        direction: "outbound",
        content:
          "Hello! Welcome to Savanna Home & Hardware. How can we help today? Reply 1 for prices, 2 for delivery, 3 to talk to our team.",
        createdAt: ago(i * 47 + 39),
        deliveryStatus: "read",
      },
      {
        id: `${c.id}-3`,
        conversationId: c.id,
        direction: "inbound",
        content: lastMessages[i],
        createdAt: ago(i * 47 + 12),
      },
    ] as DemoMessage[],
  ]),
);

const leadStatuses = [
  "new",
  "new",
  "contacted",
  "qualified",
  "new",
  "converted",
  "contacted",
  "qualified",
  "lost",
  "new",
  "converted",
  "new",
  "contacted",
  "qualified",
  "new",
  "converted",
];
const leadServices = ["cement", "plumbing", "solar", "tool-hire"];
const leads = leadStatuses.map((status, i) => {
  const person = customers[i % customers.length];
  return {
    id: uid("1e", i + 1),
    customerId: person.id,
    customerName: person.name,
    phone: person.phone,
    email: person.email,
    serviceCategory: leadServices[i % leadServices.length],
    status,
    notes: [
      "Wants 40 bags delivered to Borrowdale.",
      "Quote for school renovation.",
      "5kVA solar kit for a tuck shop.",
      "Needs mixer for two weekends.",
    ][i % 4],
    createdAt: days(Math.floor(i * 0.85), i * 13),
    updatedAt: ago(i * 90 + 5),
  };
});

const objectives = [
  {
    id: uid("0b", 1),
    text: "Find building contractors in Harare who order materials by phone or WhatsApp",
    status: "awaiting_approval",
    created_at: days(1, 120),
    completed_at: null,
    result_summary:
      "Found 12 businesses, researched 9, qualified 5, matched 5, pitched 4. A campaign is waiting for your approval.",
    error: null,
  },
  {
    id: uid("0b", 2),
    text: "Find private schools in Harare planning renovations this year",
    status: "completed",
    created_at: days(6),
    completed_at: days(6, -40),
    result_summary:
      "Found 8 businesses, researched 7, qualified 3, matched 3, pitched 3. Approved: 3 emails scheduled.",
    error: null,
  },
  {
    id: uid("0b", 3),
    text: "Find guest lodges in Bulawayo that could use solar backup",
    status: "running",
    created_at: ago(9),
    completed_at: null,
    result_summary: null,
    error: null,
  },
];

const AGENTS = [
  ["market_researcher", "Identify target segments and find candidate businesses"],
  ["qualifier", "Score prospects against the ideal customer profile"],
  ["solution_matcher", "Match each qualified prospect to the best offering"],
  ["copywriter", "Write personalised pitches for qualified prospects"],
  ["outreach_manager", "Prepare the campaign proposal for approval"],
] as const;

function tasksFor(objectiveId: string, done: number) {
  return AGENTS.map(([agent, title], i) => ({
    id: `${objectiveId.slice(0, 8)}-task-${i}`,
    agent_key: agent,
    title,
    status: i < done ? "succeeded" : i === done ? "running" : "queued",
    attempts: i <= done ? 1 : 0,
    max_attempts: 3,
    output:
      i < done
        ? {
            text: [
              "Searched the web and saved 12 candidate businesses with websites.",
              "Scored 9 researched prospects; 5 met the threshold of 60.",
              "Matched each qualified prospect to Cement & building materials or Tool hire.",
              "Drafted 4 pitches that cite evidence from each website.",
              "Proposed a campaign to 4 contractors, at most 4 emails per day.",
            ][i],
            toolCalls: [6, 9, 5, 4, 1][i],
            tokens: [5200, 7400, 3100, 6800, 900][i],
          }
        : null,
    error: null,
    cost_tokens: i < done ? [5200, 7400, 3100, 6800, 900][i] : 0,
    started_at: i <= done ? ago(60 - i * 8) : null,
    finished_at: i < done ? ago(55 - i * 8) : null,
    run_after: ago(60),
  }));
}

const prospectNames = [
  ["Moyo Builders", "moyobuilders.co.zw", "Harare", "Construction"],
  ["Kopje Contractors", "kopjecontractors.co.zw", "Harare", "Construction"],
  ["Greendale Roofing", "greendaleroofing.co.zw", "Harare", "Roofing"],
  ["Mabelreign Projects", "mabelreignprojects.co.zw", "Harare", "Construction"],
  ["Avondale Renovations", "avondalereno.co.zw", "Harare", "Renovations"],
  ["Hillside Academy", "hillsideacademy.ac.zw", "Harare", "Education"],
  ["St. Anne's College", "stannes.ac.zw", "Harare", "Education"],
  ["Matopos Lodge", "matoposlodge.co.zw", "Bulawayo", "Hospitality"],
];
const prospectStatus = [
  "qualified",
  "qualified",
  "qualified",
  "researched",
  "qualified",
  "qualified",
  "qualified",
  "candidate",
];
const prospects = prospectNames.map(([name, domain, city, industry], i) => ({
  id: uid("9a", i + 1),
  name,
  primary_domain: domain,
  website_url: `https://${domain}/`,
  city,
  industry,
  status: prospectStatus[i],
  source: i % 2 ? "web" : "google_places",
  summary: `${name} — ${industry.toLowerCase()} in ${city}. The website asks clients to call or WhatsApp for quotes.`,
  evidence_count: i === 7 ? 0 : 1 + (i % 3),
  contact_count: i === 7 ? 0 : 1,
  created_at: days(i < 5 ? 1 : 6, i * 7),
  objectiveId: i < 5 ? objectives[0].id : i < 7 ? objectives[1].id : objectives[2].id,
}));

const pitchBody = (company: string) =>
  `Hello ${company} team,\n\nI noticed on your website that clients call or WhatsApp you for quotes. We supply cement, bricks and tool hire across Harare, and you can order from us on WhatsApp in under a minute, with same-day delivery to most sites.\n\nWould it help if I sent you our contractor price list?\n\nKind regards,\nSavanna Home & Hardware`;

const campaignRecipients = prospects.slice(0, 4).map((p, i) => ({
  prospectId: p.id,
  company: p.name,
  contactId: uid("ct", i + 1),
  email: `info@${p.primary_domain}`,
  emailType: "generic",
  service: i === 2 ? "Tool hire" : "Cement & building materials",
  score: [86, 78, 72, 69][i],
  pitchDraftId: uid("pd", i + 1),
  subject: `Faster material orders for ${p.name}`,
  body: pitchBody(p.name),
}));

const approvals = [
  {
    id: uid("a9", 1),
    objective_id: objectives[0].id,
    objective_text: objectives[0].text,
    action_type: "campaign_launch",
    risk_class: "external_write",
    required_role: "admin" as const,
    summary:
      "Harare contractors: email 4 businesses, at most 4 per day. Contractors who order by phone or WhatsApp.",
    payload: {
      campaignId: uid("ca", 1),
      name: "Harare contractors",
      channel: "email",
      dailySendLimit: 4,
      totalSendLimit: 4,
      recipients: campaignRecipients,
    },
    status: "pending" as string,
    requested_by_agent: "outreach_manager",
    decided_at: null as string | null,
    decision_note: null as string | null,
    expires_at: days(-6),
    created_at: ago(70),
  },
];

const campaigns = [
  {
    id: uid("ca", 2),
    name: "Harare schools renovation",
    summary: "Private schools planning renovations.",
    status: "active",
    daily_send_limit: 3,
    total_send_limit: 3,
    objective_id: objectives[1].id,
    created_at: days(6),
    recipients: 3,
    scheduled: 0,
    sent: 3,
    failed: 0,
    replied: 2,
    interested: 1,
    optedOut: 0,
    bounced: 0,
  },
  {
    id: uid("ca", 3),
    name: "Borrowdale homeowners (pilot)",
    summary: "Homeowners with active building projects.",
    status: "completed",
    daily_send_limit: 10,
    total_send_limit: 18,
    objective_id: null,
    created_at: days(14),
    recipients: 18,
    scheduled: 0,
    sent: 17,
    failed: 0,
    replied: 6,
    interested: 3,
    optedOut: 1,
    bounced: 1,
  },
];

const replies = [
  {
    id: uid("e7", 1),
    type: "reply",
    from_email: "bursar@hillsideacademy.ac.zw",
    subject: "Re: Renovation materials for Hillside Academy",
    body_excerpt:
      "Thank you — yes, please send the price list. We start the science block in February and need roughly 600 bags of cement.",
    classification: "interested",
    classified_by: "model",
    handled: false,
    received_at: ago(180),
    company: "Hillside Academy",
    campaign: "Harare schools renovation",
    campaign_id: campaigns[0].id,
    prospect_company_id: prospects[5].id,
    message_id: "m1",
  },
  {
    id: uid("e7", 2),
    type: "reply",
    from_email: "admin@stannes.ac.zw",
    subject: "Re: Renovation materials for St. Anne's",
    body_excerpt: "Please speak to our facilities manager, Mr. Gumbo, on facilities@stannes.ac.zw.",
    classification: "wrong_person",
    classified_by: "model",
    handled: false,
    received_at: days(1, 30),
    company: "St. Anne's College",
    campaign: "Harare schools renovation",
    campaign_id: campaigns[0].id,
    prospect_company_id: prospects[6].id,
    message_id: "m2",
  },
];

const store = {
  services: [...services],
  conversations,
  messages,
  customers,
  leads,
  objectives,
  approvals,
  campaigns,
  replies,
  settings: {
    phone: "+263 242 445 120",
    email: "orders@savannahardware.co.zw",
    address: "14 Mutare Road, Msasa, Harare",
    website: "https://savannahardware.co.zw",
    automation_enabled: true,
  },
  outreach: {
    enabled: true,
    testMode: true,
    testRecipient: "owner@savannahardware.co.zw",
    senderName: "Savanna Home & Hardware",
    postalAddress: "14 Mutare Road, Msasa, Harare",
    timezone: "Africa/Harare",
    windowStartHour: 8,
    windowEndHour: 17,
    sendDays: [1, 2, 3, 4, 5],
  },
  profile: {
    icp: {
      regions: ["Harare", "Bulawayo", "Zimbabwe"],
      industries: ["construction", "roofing", "renovations", "schools", "lodges"],
      sizes: ["small business", "medium business"],
      needSignals: [
        "orders_or_enquiries_via_whatsapp_or_phone",
        "active_building_projects",
        "no_online_ordering",
      ],
      disqualifiers: ["government tenders only", "outside Zimbabwe"],
    },
    weights: { fit: 0.3, need: 0.5, reach: 0.2 },
    qualifyThreshold: 60,
  },
  rules: [
    {
      id: "r1",
      name: "Price list",
      description: "Sends the latest price list when someone asks for prices.",
      enabled: true,
      priority: 10,
      match_type: "contains",
      keywords: ["price", "how much", "quote"],
      response_text:
        "Here's our latest price list 📄 Reply with the items and quantities you need and we'll send a quote.",
      action_type: "reply",
    },
    {
      id: "r2",
      name: "Opening hours",
      description: null,
      enabled: true,
      priority: 20,
      match_type: "contains",
      keywords: ["open", "close", "hours"],
      response_text: "We're open Mon–Fri 7:30–17:00 and Sat 8:00–13:00.",
      action_type: "reply",
    },
    {
      id: "r3",
      name: "Talk to a person",
      description: "Hands the chat to the team.",
      enabled: true,
      priority: 5,
      match_type: "exact",
      keywords: ["3", "agent", "human"],
      response_text: null,
      action_type: "human_handoff",
    },
  ],
};

// ---------------------------------------------------------------------------
// Automation governance sample data (change requests, change history, templates)

const DEMO_TENANT_ID = "b0000001-0000-4000-8000-000000000001";
type DemoRequest = Record<string, unknown> & { id: string; status: string; business_id: string };
const governance: { requests: DemoRequest[]; history: Record<string, unknown>[] } = {
  requests: [
    {
      id: "cr-1",
      business_id: DEMO_TENANT_ID,
      business_name: "Savanna Home & Hardware",
      rule_id: null,
      requester_email: "owner@savanna.co.zw",
      message:
        "When customers ask about delivery to Chitungwiza, tell them it's $10 and takes 2 days.",
      status: "open",
      resolution_note: null,
      resolved_at: null,
      created_at: days(0.2),
      updated_at: days(0.2),
    },
    {
      id: "cr-2",
      business_id: DEMO_TENANT_ID,
      business_name: "Savanna Home & Hardware",
      rule_id: "r2",
      requester_email: "manager@savanna.co.zw",
      message: "We now open on Sundays 9:00–13:00, please update the hours reply.",
      status: "done",
      resolution_note: "Updated. Sunday hours are now in the reply.",
      resolved_at: days(3),
      created_at: days(4),
      updated_at: days(3),
    },
  ],
  history: [
    {
      id: "h-1",
      rule_id: "r2",
      rule_name: "Opening hours",
      action: "updated",
      actor_email: "support@camluk.co.zw",
      actor_kind: "platform",
      before: { response_text: "We're open Mon–Fri 7:30–17:00." },
      after: { response_text: "We're open Mon–Fri 7:30–17:00 and Sat 8:00–13:00." },
      created_at: days(3),
    },
    {
      id: "h-2",
      rule_id: "r1",
      rule_name: "Price list",
      action: "reply_edited",
      actor_email: "owner@savanna.co.zw",
      actor_kind: "business",
      before: { response_text: "Here's our price list." },
      after: {
        response_text:
          "Here's our latest price list 📄 Reply with the items and quantities you need and we'll send a quote.",
      },
      created_at: days(6),
    },
    {
      id: "h-3",
      rule_id: "r3",
      rule_name: "Talk to a person",
      action: "template_applied",
      actor_email: "support@camluk.co.zw",
      actor_kind: "platform",
      before: null,
      after: null,
      created_at: days(20),
    },
  ],
};

const demoTemplates = [
  [
    "delivery",
    "Delivery enquiry",
    "Customer asks about delivery areas, times or fees.",
    "send_reply",
    true,
    "Yes, Savanna Home & Hardware can arrange delivery. Send us your area and what you'd like delivered, and we'll confirm the fee and time.",
  ],
  [
    "stock",
    "Stock availability",
    "Customer asks whether an item is in stock.",
    "create_lead",
    true,
    "Let us check for you! Send the item name (and a photo if you have one) and we'll confirm availability.",
  ],
  [
    "payment",
    "Payment methods",
    "Customer asks how they can pay.",
    "send_reply",
    true,
    "Savanna Home & Hardware accepts several payment methods. Tell us what you're buying and we'll share the payment details.",
  ],
  [
    "booking",
    "Booking or appointment",
    "Customer wants to book a visit or appointment.",
    "create_lead",
    false,
    "We'd love to book you in! Please share your preferred date and time.",
  ],
] as const;

// ---------------------------------------------------------------------------
// Request handling

function paginate<T>(items: T[], params: URLSearchParams) {
  const page = Math.max(1, Number(params.get("page") ?? 1));
  const limit = Math.max(1, Number(params.get("limit") ?? 10));
  return {
    page: items.slice((page - 1) * limit, page * limit),
    pagination: {
      page,
      limit,
      total: items.length,
      totalPages: Math.max(1, Math.ceil(items.length / limit)),
    },
  };
}

function leadSummary() {
  const count = (s: string) => store.leads.filter((l) => l.status === s).length;
  return {
    total: store.leads.length,
    new: count("new"),
    contacted: count("contacted"),
    qualified: count("qualified"),
    converted: count("converted"),
    lost: count("lost"),
  };
}

function objectiveSummary(o: (typeof objectives)[number]) {
  const done = o.status === "running" ? 1 : 5;
  return {
    ...o,
    tasks_total: 5,
    tasks_succeeded: done,
    approvals_pending: store.approvals.filter(
      (a) => a.objective_id === o.id && a.status === "pending",
    ).length,
  };
}

function prospectDetail(id: string) {
  const p = prospects.find((x) => x.id === id);
  if (!p) return null;
  const qualified = p.status === "qualified";
  return {
    prospect: {
      ...p,
      address: `${p.city}, Zimbabwe`,
      phone: "+263 242 700 000",
      size_estimate: "small business",
      profile: {
        summary: p.summary,
        needSignals: [
          {
            signal: "orders_or_enquiries_via_whatsapp_or_phone",
            note: "Website says: “Call or WhatsApp us for a quote.”",
            evidenceId: `${id}-ev1`,
          },
        ],
      },
    },
    evidence: p.evidence_count
      ? [
          {
            id: `${id}-ev1`,
            source_url: p.website_url,
            fetched_at: p.created_at,
            http_status: 200,
            robots_allowed: true,
            excerpt:
              "Call or WhatsApp us for a quote. We build homes, schools and commercial sites across Harare.",
            extracted_fields: { title: p.name, description: `${p.industry} in ${p.city}` },
          },
        ]
      : [],
    contacts: p.contact_count
      ? [
          {
            id: `${id}-ct1`,
            name: null,
            role: null,
            email: `info@${p.primary_domain}`,
            email_type: "generic",
            phone: null,
            source_evidence_id: `${id}-ev1`,
            lawful_basis: "legitimate_interest_b2b",
            retention_until: days(-170),
          },
        ]
      : [],
    objectives: [
      {
        id: p.objectiveId,
        text: objectives.find((o) => o.id === p.objectiveId)!.text,
        status: objectives.find((o) => o.id === p.objectiveId)!.status,
      },
    ],
    score: qualified
      ? {
          score: 78,
          components: { fit: 85, need: 80, reach: 70, confidence: 90 },
          explanation: [
            "industry: yes (construction)",
            "need signal: orders_or_enquiries_via_whatsapp_or_phone (strong)",
            "reach: generic email on website",
          ],
          disqualified_reason: null,
          created_at: p.created_at,
        }
      : null,
    match: qualified
      ? {
          service: "Cement & building materials",
          fit_score: 82,
          rationale: `${p.name} asks clients to WhatsApp for quotes, so ordering materials on WhatsApp fits how they already work.`,
          evidence_ids: [`${id}-ev1`],
        }
      : null,
    pitches: qualified
      ? [
          {
            id: `${id}-pd`,
            version: 1,
            subject: `Faster material orders for ${p.name}`,
            body: pitchBody(p.name),
            status: "proposed",
            service: "Cement & building materials",
            contact_email: `info@${p.primary_domain}`,
            created_at: p.created_at,
          },
        ]
      : [],
  };
}

function campaignDetail(id: string) {
  const c = store.campaigns.find((x) => x.id === id);
  if (!c) return null;
  const pool =
    id === campaigns[0].id ? prospects.slice(5, 7).concat(prospects[0]) : prospects.slice(0, 5);
  const msgs = Array.from({ length: Math.min(c.recipients, 8) }, (_, i) => {
    const p = pool[i % pool.length];
    return {
      id: `${id}-m${i}`,
      step: 0,
      to_email: `info@${p.primary_domain}`,
      subject: `Faster material orders for ${p.name}`,
      status: i < c.sent ? "sent" : "scheduled",
      status_reason: null,
      test_delivery: false,
      scheduled_for: days(5),
      dispatched_at: days(5),
      sent_at: i < c.sent ? days(5, -i * 20) : null,
      prospect_company_id: p.id,
      company: p.name,
      stage: i === 0 ? "replied" : i < c.sent ? "contacted" : "approved",
    };
  });
  return { campaign: c, messages: msgs, events: store.replies.filter((r) => r.campaign_id === id) };
}

const ok = <T>(value: T) => value;

/** Answers an API call from the demo store. */
export async function demoFetch(path: string, options: RequestInit = {}): Promise<unknown> {
  await new Promise((resolve) => setTimeout(resolve, 120 + Math.random() * 180));
  // Return a copy, like a real network response: handing back the in-memory store itself
  // would let React Query see a mutated object as unchanged and skip re-rendering.
  const result = route(path, options);
  return result === undefined ? result : structuredClone(result);
}

function route(path: string, options: RequestInit): unknown {
  const url = new URL(path, "https://demo.local");
  const method = (options.method ?? "GET").toUpperCase();
  const body = typeof options.body === "string" && options.body ? JSON.parse(options.body) : {};
  const p = url.pathname;
  const q = url.searchParams;
  const seg = p.split("/").filter(Boolean); // ["api", ...]

  if (p === "/api/businesses") {
    return {
      businesses: [
        {
          id: BUSINESS_ID,
          name: "Savanna Home & Hardware",
          slug: "savanna",
          status: "active",
          role: "owner",
        },
      ],
    };
  }
  if (p === "/api/platform/me") return { userId: "demo-admin", role: "super_admin" };
  if (p.startsWith("/api/platform/")) return platformFetch(p, method, body);

  // CRM
  if (p === "/api/services") {
    if (method === "POST") {
      const service = {
        id: `svc-${Date.now()}`,
        active: true,
        description: "",
        category: "general",
        ...body,
      };
      store.services.unshift(service);
      return { service };
    }
    return { services: store.services };
  }
  if (seg[1] === "services" && seg[2]) {
    const service = store.services.find((s) => s.id === seg[2]);
    if (method === "PATCH" || method === "PUT") Object.assign(service ?? {}, body);
    if (method === "DELETE") store.services = store.services.filter((s) => s.id !== seg[2]);
    return { service };
  }
  if (p === "/api/conversations") {
    let list = store.conversations;
    const status = q.get("status");
    const search = q.get("search")?.toLowerCase();
    if (status) list = list.filter((c) => c.status === status);
    if (search)
      list = list.filter((c) => `${c.customerName} ${c.phone}`.toLowerCase().includes(search));
    const { page, pagination } = paginate(list, q);
    return { conversations: page, pagination };
  }
  if (seg[1] === "conversations" && seg[3] === "status") {
    const c = store.conversations.find((x) => x.id === seg[2]);
    if (c && body.status) c.status = body.status;
    return { conversation: c };
  }
  if (seg[1] === "conversations" && seg[3] === "read") return { ok: true };
  if (seg[1] === "messages" && seg[2]) {
    const list = (store.messages[seg[2]] ??= []);
    if (method === "POST") {
      const message: DemoMessage = {
        id: `msg-${Date.now()}`,
        conversationId: seg[2],
        direction: "outbound",
        content: String(body.content ?? ""),
        createdAt: new Date().toISOString(),
        deliveryStatus: "delivered",
      };
      list.push(message);
      const c = store.conversations.find((x) => x.id === seg[2]);
      if (c) Object.assign(c, { lastMessage: message.content, updatedAt: message.createdAt });
      return { message };
    }
    return { messages: list };
  }
  if (p === "/api/leads") {
    let list = store.leads;
    if (q.get("status")) list = list.filter((l) => l.status === q.get("status"));
    if (q.get("service")) list = list.filter((l) => l.serviceCategory === q.get("service"));
    const { page, pagination } = paginate(list, q);
    return { leads: page, pagination, summary: leadSummary() };
  }
  if (seg[1] === "leads" && seg[2]) {
    const lead = store.leads.find((l) => l.id === seg[2]);
    if (lead && method !== "GET")
      Object.assign(lead, body, { updatedAt: new Date().toISOString() });
    return { lead };
  }
  if (p === "/api/customers") {
    const search = q.get("search")?.toLowerCase();
    const list = store.customers
      .filter((c) => !search || `${c.name} ${c.phone} ${c.email}`.toLowerCase().includes(search))
      .map((c, i) => ({
        id: c.id,
        name: c.name,
        phone: c.phone,
        email: c.email,
        tags: c.tags,
        notes: c.notes,
        conversationCount: 1,
        leadCount: store.leads.filter((l) => l.customerId === c.id).length,
        latestConversation: conversations[i]?.updatedAt ?? null,
        createdAt: c.created_at,
        updatedAt: c.updated_at,
      }));
    const { page, pagination } = paginate(list, q);
    return { customers: page, pagination };
  }
  if (seg[1] === "customers" && seg[2]) {
    const c = store.customers.find((x) => x.id === seg[2]);
    if (c && method !== "GET") Object.assign(c, body);
    return c
      ? {
          customer: {
            ...c,
            conversations: store.conversations
              .filter((x) => x.customerId === c.id)
              .map((x) => ({ id: x.id, status: x.status, updated_at: x.updatedAt })),
            leads: store.leads
              .filter((l) => l.customerId === c.id)
              .map((l) => ({
                id: l.id,
                status: l.status,
                service_category: l.serviceCategory,
                created_at: l.createdAt,
              })),
          },
        }
      : { customer: null };
  }
  if (p === "/api/settings") {
    if (method === "PUT" || method === "PATCH") Object.assign(store.settings, body);
    return { settings: store.settings };
  }
  if (p === "/api/automation/rules") return { rules: store.rules };
  const replyEdit = p.match(/^\/api\/automation\/rules\/([^/]+)\/reply$/);
  if (replyEdit && method === "PATCH") {
    const rule = store.rules.find((r) => r.id === replyEdit[1]);
    if (!rule) return ok({ rule: null });
    const before = { ...rule };
    rule.response_text = String(body.responseText ?? "").trim();
    governance.history.unshift({
      id: `h-${Date.now()}`,
      rule_id: rule.id,
      rule_name: rule.name,
      action: "reply_edited",
      actor_email: "owner@savanna.co.zw",
      actor_kind: "business",
      before: { response_text: before.response_text },
      after: { response_text: rule.response_text },
      created_at: new Date().toISOString(),
    });
    return { rule };
  }
  if (p === "/api/automation/requests") {
    if (method === "POST") {
      const request = {
        id: `cr-${Date.now()}`,
        business_id: DEMO_TENANT_ID,
        business_name: "Savanna Home & Hardware",
        rule_id: (body.ruleId as string | null) ?? null,
        requester_email: "owner@savanna.co.zw",
        message: String(body.message ?? "").trim(),
        status: "open",
        resolution_note: null,
        resolved_at: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      governance.requests.unshift(request);
      return { request };
    }
    return { requests: governance.requests };
  }

  // AI engine
  if (p === "/api/engine/objectives") {
    if (method === "POST") {
      const objective = {
        id: `obj-${Date.now()}`,
        text: String(body.text ?? ""),
        status: "running",
        created_at: new Date().toISOString(),
        completed_at: null,
        result_summary: null,
        error: null,
      };
      store.objectives.unshift(objective);
      return { objective };
    }
    return { objectives: store.objectives.map(objectiveSummary) };
  }
  if (seg[1] === "engine" && seg[2] === "objectives" && seg[3]) {
    const o = store.objectives.find((x) => x.id === seg[3]) ?? store.objectives[0];
    const done = o.status === "running" ? 1 : 5;
    return {
      objective: o,
      tasks: tasksFor(o.id, done),
      approvals: store.approvals.filter((a) => a.objective_id === o.id),
    };
  }
  if (seg[1] === "engine" && seg[2] === "tasks") {
    return {
      events: [
        { id: "1", type: "status_change", payload: { status: "running" }, created_at: ago(60) },
        {
          id: "2",
          type: "model_call",
          payload: { provider: "anthropic", step: 1 },
          created_at: ago(59),
        },
        { id: "3", type: "tool_call", payload: { tool: "discovery.search" }, created_at: ago(59) },
        {
          id: "4",
          type: "tool_result",
          payload: { tool: "discovery.search" },
          created_at: ago(58),
        },
        { id: "5", type: "status_change", payload: { status: "succeeded" }, created_at: ago(55) },
      ],
    };
  }
  if (p === "/api/engine/prospects") {
    const objectiveId = q.get("objectiveId");
    const status = q.get("status");
    return {
      prospects: prospects.filter(
        (x) => (!objectiveId || x.objectiveId === objectiveId) && (!status || x.status === status),
      ),
    };
  }
  if (seg[1] === "engine" && seg[2] === "prospects" && seg[3]) return prospectDetail(seg[3]);
  if (p === "/api/engine/approvals") {
    const status = q.get("status");
    return {
      approvals: store.approvals.filter((a) => !status || status === "all" || a.status === status),
    };
  }
  if (seg[2] === "approvals" && seg[4] === "decision") {
    const a = store.approvals.find((x) => x.id === seg[3]);
    if (a) {
      a.status = body.decision === "approved" ? "approved" : "rejected";
      a.decided_at = new Date().toISOString();
      const o = store.objectives.find((x) => x.id === a.objective_id);
      if (o) o.status = a.status === "approved" ? "completed" : "cancelled";
      if (a.status === "approved") {
        store.campaigns.unshift({
          id: uid("ca", 1),
          name: "Harare contractors",
          summary: "Contractors who order by phone or WhatsApp.",
          status: "active",
          daily_send_limit: 4,
          total_send_limit: 4,
          objective_id: a.objective_id,
          created_at: new Date().toISOString(),
          recipients: 4,
          scheduled: 4,
          sent: 0,
          failed: 0,
          replied: 0,
          interested: 0,
          optedOut: 0,
          bounced: 0,
        });
      }
    }
    return { approval: a };
  }
  if (p === "/api/engine/campaigns") return { campaigns: store.campaigns };
  if (seg[2] === "campaigns" && seg[3] && seg[4]) {
    const c = store.campaigns.find((x) => x.id === seg[3]);
    if (c) c.status = seg[4] === "pause" ? "paused" : "active";
    return { status: c?.status };
  }
  if (seg[2] === "campaigns" && seg[3]) return campaignDetail(seg[3]);
  if (p === "/api/engine/replies") {
    const open = q.get("filter") !== "all";
    return { replies: store.replies.filter((r) => !open || !r.handled) };
  }
  if (seg[2] === "replies" && seg[3]) {
    const r = store.replies.find((x) => x.id === seg[3]);
    if (r) {
      if (body.classification)
        Object.assign(r, { classification: body.classification, classified_by: "user" });
      if (body.handled !== undefined) r.handled = body.handled;
    }
    return { reply: r };
  }
  if (p === "/api/engine/growth-profile") {
    if (method === "PUT") Object.assign(store.profile, body);
    return { profile: store.profile, isDefault: false };
  }
  if (p === "/api/engine/outreach/settings") {
    if (method === "PUT") Object.assign(store.outreach, body);
    return {
      settings: store.outreach,
      isDefault: false,
      server: {
        globallyEnabled: true,
        n8nReady: true,
        from: "Savanna Home & Hardware <hello@outreach.savannahardware.co.zw>",
      },
    };
  }
  if (p === "/api/engine/integrations/n8n") {
    return {
      businessId: BUSINESS_ID,
      configured: true,
      outreachFrom: "Savanna Home & Hardware <hello@outreach.savannahardware.co.zw>",
      workflows: [],
      executions: [
        {
          id: "x1",
          workflow_key: "send_email",
          status: "succeeded",
          attempt: 1,
          error: null,
          created_at: days(5),
          finished_at: days(5),
        },
        {
          id: "x2",
          workflow_key: "echo",
          status: "succeeded",
          attempt: 1,
          error: null,
          created_at: days(7),
          finished_at: days(7),
        },
      ],
    };
  }
  if (p.startsWith("/api/engine/integrations/n8n/"))
    return { execution: { id: `x-${Date.now()}`, status: "pending" } };
  if (p.startsWith("/api/engine/agents")) return { agents: [] };

  // Anything else (platform admin, unknown writes): acknowledge without effect.
  return ok(method === "GET" ? {} : { ok: true });
}

// ---------------------------------------------------------------------------
// Platform (Camluk staff) sample data

const tenants = [
  ["Savanna Home & Hardware", "savanna", "active", 4, 128, 46, 212, 5, 1, 120],
  ["Mbare Fresh Grocers", "mbare-fresh", "active", 3, 342, 71, 518, 18, 2, 95],
  ["Hillside Academy", "hillside-academy", "active", 2, 61, 22, 140, 6, 1, 64],
  ["Kopje Auto Spares", "kopje-auto", "active", 2, 77, 19, 96, 34, 1, 41],
  ["Matopos Lodge", "matopos-lodge", "suspended", 1, 15, 4, 22, 3, 0, 30],
  ["Dinas Day Care", "dinas-day-care", "archived", 1, 0, 0, 0, 1, 0, 80],
] as const;

const tenantProfiles: Record<string, Record<string, string | null>> = {
  savanna: {
    industry: "Hardware & building supplies",
    description:
      "Sells cement, roofing, paint and plumbing supplies to contractors and homeowners, with delivery across Harare and Mashonaland East.",
    city: "Harare",
    phone: "+263 77 210 4455",
    email: "sales@savanna.co.zw",
    website: "https://savanna.co.zw",
  },
  "mbare-fresh": {
    industry: "Food & beverage",
    description: "Wholesale fresh produce for restaurants, schools and corner shops.",
    city: "Harare",
    phone: "+263 71 555 0192",
  },
  "hillside-academy": { industry: "Education", city: "Bulawayo" },
  "kopje-auto": { industry: "Automotive", city: "Harare" },
  "matopos-lodge": { industry: "Hospitality & tourism", city: "Matobo" },
  "dinas-day-care": {},
};

type DemoTenant = {
  id: string;
  name: string;
  slug: string;
  status: string;
  created_at: string;
  members: number;
  customers: number;
  leads: number;
  conversations: number;
  services: number;
  [profileField: string]: string | number | null;
};

const platform: { businesses: DemoTenant[] } = {
  businesses: tenants.map(
    ([name, slug, status, members, customers, leads, conversations, services, , age], i) => ({
      id: uid("b0", i + 1),
      name,
      slug,
      status: status as string,
      created_at: days(age),
      members,
      customers,
      leads,
      conversations,
      services,
      industry: null,
      description: null,
      city: null,
      phone: null,
      email: null,
      website: null,
      country: "Zimbabwe",
      timezone: "Africa/Harare",
      currency: "USD",
      ...tenantProfiles[slug],
    }),
  ),
};

const demoStaff = {
  you: "demo-admin",
  profile: { name: "Demo Admin" as string | null },
  staff: [
    {
      userId: "demo-admin",
      role: "super_admin",
      email: "admin@camluk.co.zw",
      name: "Demo Admin",
      addedAt: days(120),
      lastSignInAt: days(0.01),
      status: "active",
    },
    {
      userId: "demo-staff-2",
      role: "support_admin",
      email: "rudo@camluk.co.zw",
      name: "Rudo Chikwanha",
      addedAt: days(40),
      lastSignInAt: days(1),
      status: "active",
    },
    {
      userId: "demo-staff-3",
      role: "support_admin",
      email: "farai@camluk.co.zw",
      name: "Farai Ncube",
      addedAt: days(2),
      lastSignInAt: null,
      status: "invited",
    },
  ] as {
    userId: string;
    role: string;
    email: string;
    name: string;
    addedAt: string;
    lastSignInAt: string | null;
    status: string;
  }[],
};

function staffFetch(p: string, method: string, body: Record<string, unknown>): unknown {
  if (p === "/api/platform/profile") {
    if (method === "PATCH") demoStaff.profile.name = String(body.name ?? "").trim();
    const me = demoStaff.staff[0];
    return {
      profile: {
        userId: me.userId,
        email: me.email,
        name: demoStaff.profile.name,
        role: me.role,
        addedAt: me.addedAt,
        lastSignInAt: me.lastSignInAt,
        staffDomain: true,
      },
    };
  }
  if (p === "/api/platform/staff") {
    if (method === "POST") {
      const email = String(body.email ?? "").toLowerCase();
      if (!email.endsWith("@camluk.co.zw"))
        throw new Error("Staff accounts must use a Camluk email address (@camluk.co.zw).");
      const member = {
        userId: `demo-staff-${Date.now()}`,
        role: String(body.role ?? "support_admin"),
        email,
        name: String(body.name ?? ""),
        addedAt: new Date().toISOString(),
        lastSignInAt: null,
        status: "invited",
      };
      demoStaff.staff.push(member);
      return { staff: member };
    }
    return {
      staff: demoStaff.staff,
      allowedDomains: ["camluk.co.zw"],
      canManage: true,
      currentUserId: demoStaff.you,
    };
  }
  const match = p.match(/^\/api\/platform\/staff\/([^/]+)(\/resend)?$/);
  if (match) {
    const member = demoStaff.staff.find((m) => m.userId === match[1]);
    if (match[2]) return { resent: true };
    if (method === "DELETE") demoStaff.staff = demoStaff.staff.filter((m) => m !== member);
    if (method === "PATCH" && member) member.role = String(body.role);
    return { staff: member, removed: method === "DELETE" };
  }
  return undefined;
}

function platformFetch(p: string, method: string, body: Record<string, unknown>): unknown {
  const staffResult = staffFetch(p, method, body);
  if (staffResult !== undefined) return staffResult;
  const seg = p.split("/").filter(Boolean).slice(1); // platform, businesses|onboarding, id, …
  if (p === "/api/platform/businesses") {
    if (method === "POST") {
      const business = {
        id: `b-${Date.now()}`,
        name: String(body.name ?? "New business"),
        slug: String(body.slug ?? "new-business"),
        status: "active",
        created_at: new Date().toISOString(),
        members: 1,
        customers: 0,
        leads: 0,
        conversations: 0,
        services: 0,
        ...((body.profile as Record<string, string>) ?? {}),
      };
      platform.businesses.unshift(business);
      return { business };
    }
    return { businesses: platform.businesses };
  }
  if (p === "/api/platform/automation-requests")
    return {
      requests: governance.requests.filter((r) => ["open", "in_progress"].includes(r.status)),
    };
  if (seg[1] === "onboarding" && seg[2]) {
    const b = platform.businesses.find((x) => x.id === seg[2]) ?? platform.businesses[0];
    const done = b.status === "active";
    return {
      onboarding: {
        business_details_completed: true,
        workspace_completed: true,
        services_completed: b.services > 0,
        whatsapp_completed: done,
        automation_completed: done,
        verification_completed: done && b.leads > 20,
        completed_at: done && b.leads > 20 ? b.created_at : null,
      },
      readiness: {
        business: { id: b.id, name: b.name, status: b.status },
        checks: {
          business_details: true,
          workspace: true,
          services: b.services > 0,
          whatsapp: done,
          automation: done,
        },
        counts: {
          services: b.services,
          whatsappChannels: done ? 1 : 0,
          activeAutomationRules: done ? 3 : 0,
        },
      },
    };
  }
  if (seg[1] === "businesses" && seg[2]) {
    const b = platform.businesses.find((x) => x.id === seg[2]) ?? platform.businesses[0];
    if (seg[3] === "automation" && seg[4] === "history") return { changes: governance.history };
    if (seg[3] === "automation" && seg[4] === "requests") {
      if (method === "PATCH" && seg[5]) {
        const request = governance.requests.find((r) => r.id === seg[5]);
        if (request)
          Object.assign(request, {
            status: body.status,
            resolution_note: (body.resolutionNote as string) || null,
            resolved_at: ["done", "declined"].includes(String(body.status))
              ? new Date().toISOString()
              : null,
          });
        return { request };
      }
      return { requests: governance.requests.filter((r) => r.business_id === b.id) };
    }
    if (seg[3] === "automation" && seg[4] === "templates") {
      const names = new Set(store.rules.map((r) => r.name.toLowerCase()));
      if (method === "POST") {
        const keys = (body.keys as string[]) ?? [];
        const rules = demoTemplates
          .filter(([key, name]) => keys.includes(key) && !names.has(name.toLowerCase()))
          .map(([key, name, description, actionType, , reply]) => ({
            id: `r-${key}`,
            name,
            description,
            enabled: true,
            priority: 40,
            match_type: "any",
            keywords: [key],
            response_text: reply,
            action_type: actionType,
          }));
        store.rules.push(...rules);
        for (const rule of rules)
          governance.history.unshift({
            id: `h-${rule.id}`,
            rule_id: rule.id,
            rule_name: rule.name,
            action: "template_applied",
            actor_email: "you@camluk.co.zw",
            actor_kind: "platform",
            before: null,
            after: null,
            created_at: new Date().toISOString(),
          });
        return { rules, skipped: keys.length - rules.length };
      }
      return {
        industry: b.industry ?? null,
        templates: demoTemplates.map(
          ([key, name, description, actionType, recommended, reply]) => ({
            key,
            name,
            description,
            keywords: [key, `${key}s`],
            actionType,
            priority: 40,
            responseText: reply,
            recommended,
            added: names.has(name.toLowerCase()),
          }),
        ),
      };
    }
    if (seg[3] === "automation")
      return { rules: store.rules.map((r) => ({ ...r, action_config: {} })) };
    if (seg[3] === "whatsapp")
      return {
        channels: [
          {
            id: "ch-1",
            name: "Main line",
            whatsapp_business_account_id: "209384756102",
            phone_number_id: "102938475610",
            graph_api_version: "v23.0",
            active: true,
          },
        ],
      };
    if (method === "DELETE" && !seg[3]) {
      platform.businesses = platform.businesses.filter((x) => x.id !== b.id);
      return { deleted: true, summary: { name: b.name, slug: b.slug } };
    }
    if (method === "PATCH") {
      if (typeof body.status === "string") b.status = body.status;
      if (typeof body.name === "string") b.name = body.name;
      if (body.profile && typeof body.profile === "object")
        for (const [key, value] of Object.entries(body.profile as Record<string, string>))
          b[key] = value.trim() ? value.trim() : null;
    }
    return {
      business: {
        ...b,
        member_count: b.members,
        whatsappChannels: 1,
        members: Array.from({ length: b.members }, (_, i) => ({
          id: `m${i}`,
          user_id: `u${i}`,
          role: i === 0 ? "owner" : i === 1 ? "admin" : "member",
          email: ["owner", "manager", "sales", "support"][i] + "@" + b.slug + ".co.zw",
          created_at: b.created_at,
        })),
      },
    };
  }
  return { ok: true };
}
