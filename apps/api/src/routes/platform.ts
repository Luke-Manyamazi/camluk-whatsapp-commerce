import { Router } from "express";
import { supabase } from "../lib/supabase.js";
import { getEnginePool } from "../engine/db.js";
import { PROFILE_COLUMNS, parseBusinessProfile } from "../lib/business-profile.js";
import { requirePlatformAdmin, type PlatformAdminRequest } from "../middleware/platform-admin.js";
import {
  createAutomationRule,
  deleteAutomationRule,
  getAutomationRuleById,
  getAutomationRules,
  isAutomationMatchType,
  updateAutomationRule,
} from "../services/automation.js";
import {
  REQUEST_STATUSES,
  classifyUpdate,
  listChangeRequests,
  listRuleChanges,
  recordRuleChange,
  updateChangeRequest,
  type Actor,
  type RequestStatus,
} from "../services/automation-governance.js";
import {
  AUTOMATION_TEMPLATES,
  isRecommended,
  renderTemplateText,
  type TemplateContext,
} from "../lib/automation-templates.js";
import {
  createWhatsAppChannel,
  listWhatsAppChannelsForBusiness,
  updateWhatsAppChannel,
} from "../services/whatsapp-channels.js";

const router = Router();
router.use(requirePlatformAdmin);

const BASE_COLUMNS = "id, name, slug, status, created_at";
const BUSINESS_COLUMNS = `${BASE_COLUMNS}, ${PROFILE_COLUMNS}`;

/** True when the business profile migration has not been applied to this database yet. */
function missingProfileColumns(error: { code?: string; message?: string } | null): boolean {
  return Boolean(
    error &&
    (error.code === "42703" ||
      error.code === "PGRST204" ||
      /column .* does not exist|Could not find the '.*' column/i.test(error.message ?? "")),
  );
}
type BusinessRow = {
  id: string;
  name: string;
  slug: string;
  status: string;
  created_at: string;
  [column: string]: unknown;
};
type RowResult = { data: BusinessRow | null; error: { code?: string; message: string } | null };
const PROFILE_PENDING =
  "The business profile is not available until the latest database migration is applied.";

/** Where invite links send a new owner to choose a password: the requesting web app. */
function inviteRedirect(origin: string | undefined): string | undefined {
  const allowed = (process.env.CORS_ORIGINS || "http://localhost:3000")
    .split(",")
    .map((value) => value.trim().replace(/\/+$/, ""))
    .filter(Boolean);
  const base = origin && allowed.includes(origin) ? origin : allowed[0];
  return base ? `${base}/reset-password` : undefined;
}

router.get("/me", (req: PlatformAdminRequest, res) => {
  res.json({ userId: req.platformUserId, role: req.platformRole });
});

async function businessStats(businessId: string) {
  const [memberships, customers, leads, conversations, services, channels] = await Promise.all([
    supabase
      .from("business_memberships")
      .select("id", { count: "exact", head: true })
      .eq("business_id", businessId),
    supabase
      .from("customers")
      .select("id", { count: "exact", head: true })
      .eq("business_id", businessId),
    supabase
      .from("leads")
      .select("id", { count: "exact", head: true })
      .eq("business_id", businessId),
    supabase
      .from("conversations")
      .select("id", { count: "exact", head: true })
      .eq("business_id", businessId),
    supabase
      .from("services")
      .select("id", { count: "exact", head: true })
      .eq("business_id", businessId),
    supabase
      .from("whatsapp_channels")
      .select("id", { count: "exact", head: true })
      .eq("business_id", businessId)
      .eq("active", true),
  ]);
  return {
    members: memberships.count ?? 0,
    customers: customers.count ?? 0,
    leads: leads.count ?? 0,
    conversations: conversations.count ?? 0,
    services: services.count ?? 0,
    whatsappChannels: channels.count ?? 0,
  };
}

router.get("/businesses", async (_req, res) => {
  try {
    const { data: businesses, error } = await supabase
      .from("businesses")
      .select("id, name, slug, status, created_at")
      .order("created_at", { ascending: false });
    if (error) throw error;
    const enriched = await Promise.all(
      (businesses ?? []).map(async (business) => ({
        ...business,
        ...(await businessStats(business.id)),
      })),
    );
    res.json({ businesses: enriched });
  } catch (error) {
    console.error("Platform businesses request failed:", error);
    res.status(500).json({ error: "Internal Server Error", message: "Unable to load businesses." });
  }
});

router.get("/businesses/:id", async (req, res) => {
  try {
    const lookup = (columns: string) =>
      supabase
        .from("businesses")
        .select(columns)
        .eq("id", String(req.params.id))
        .maybeSingle() as unknown as Promise<RowResult>;
    let { data: business, error } = await lookup(BUSINESS_COLUMNS);
    if (missingProfileColumns(error)) ({ data: business, error } = await lookup(BASE_COLUMNS));
    if (error) throw error;
    if (!business) return res.status(404).json({ message: "Business not found." });
    const { data: memberships, error: memberError } = await supabase
      .from("business_memberships")
      .select("id, user_id, role, created_at")
      .eq("business_id", business.id)
      .order("created_at", { ascending: true });
    if (memberError) throw memberError;
    const members = await Promise.all(
      (memberships ?? []).map(async (member) => {
        const { data: userData } = await supabase.auth.admin.getUserById(member.user_id);
        return { ...member, email: userData.user?.email ?? null };
      }),
    );
    res.json({ business: { ...business, ...(await businessStats(business.id)), members } });
  } catch (error) {
    console.error("Platform business lookup failed:", error);
    res.status(500).json({ message: "Unable to load business." });
  }
});

router.post("/businesses", async (req, res) => {
  try {
    const { name, slug, ownerEmail, ownerPassword, ownerName, profile } = req.body ?? {};
    const inviteOwner = req.body?.inviteOwner === true;
    const parsedProfile = parseBusinessProfile(profile);
    if (!parsedProfile.ok) return res.status(400).json({ message: parsedProfile.message });
    if (typeof name !== "string" || !name.trim())
      return res.status(400).json({ message: "Business name is required." });
    if (typeof slug !== "string" || !slug.trim())
      return res.status(400).json({ message: "Business slug is required." });
    if (typeof ownerEmail !== "string" || !ownerEmail.trim())
      return res.status(400).json({ message: "Owner email is required." });
    if (
      ownerPassword !== undefined &&
      (typeof ownerPassword !== "string" || ownerPassword.length < 8)
    )
      return res.status(400).json({ message: "Owner password must be at least 8 characters." });
    const cleanSlug = slug
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, "-")
      .replace(/^-+|-+$/g, "");
    const cleanEmail = ownerEmail.trim().toLowerCase();
    if (!cleanSlug) return res.status(400).json({ message: "A valid slug is required." });
    const { data: existingBusiness } = await supabase
      .from("businesses")
      .select("id")
      .eq("slug", cleanSlug)
      .maybeSingle();
    if (existingBusiness)
      return res.status(409).json({ message: "A business with this slug already exists." });
    let ownerUserId: string;
    const { data: existingUsers } = await supabase.auth.admin.listUsers({ page: 1, perPage: 1000 });
    const existingUser = existingUsers.users.find(
      (user) => user.email?.toLowerCase() === cleanEmail,
    );
    const displayName =
      typeof ownerName === "string" && ownerName.trim() ? ownerName.trim() : cleanEmail;
    if (existingUser) {
      const { data: staffRow } = await supabase
        .from("platform_admins")
        .select("user_id")
        .eq("user_id", existingUser.id)
        .maybeSingle();
      if (staffRow)
        return res.status(409).json({
          message:
            "That email belongs to a Camluk staff login. Use a separate email for the business owner.",
        });
    }
    if (existingUser) ownerUserId = existingUser.id;
    else if (inviteOwner) {
      const { data: invited, error: inviteError } = await supabase.auth.admin.inviteUserByEmail(
        cleanEmail,
        { data: { display_name: displayName }, redirectTo: inviteRedirect(req.get("origin")) },
      );
      if (inviteError || !invited.user)
        return res
          .status(400)
          .json({ message: inviteError?.message ?? "Unable to send the owner invite." });
      ownerUserId = invited.user.id;
    } else {
      if (typeof ownerPassword !== "string")
        return res.status(400).json({
          message: "Send an invite, or set a password, to create a new owner account.",
        });
      const { data: createdUser, error: userError } = await supabase.auth.admin.createUser({
        email: cleanEmail,
        password: ownerPassword,
        email_confirm: true,
        user_metadata: { display_name: displayName },
      });
      if (userError || !createdUser.user)
        return res
          .status(400)
          .json({ message: userError?.message ?? "Unable to create owner account." });
      ownerUserId = createdUser.user.id;
    }
    const insert = (row: Record<string, unknown>, columns: string) =>
      supabase
        .from("businesses")
        .insert(row)
        .select(columns)
        .single() as unknown as Promise<RowResult>;
    const baseRow = { name: name.trim(), slug: cleanSlug, status: "active" };
    let { data: business, error: businessError } = await insert(
      { ...baseRow, ...parsedProfile.profile },
      BUSINESS_COLUMNS,
    );
    if (missingProfileColumns(businessError))
      ({ data: business, error: businessError } = await insert(baseRow, BASE_COLUMNS));
    if (businessError || !business)
      return res
        .status(400)
        .json({ message: businessError?.message ?? "Unable to create business." });
    const { error: membershipError } = await supabase
      .from("business_memberships")
      .insert({ business_id: business.id, user_id: ownerUserId, role: "owner" });
    if (membershipError) {
      await supabase.from("businesses").delete().eq("id", business.id);
      if (!existingUser) await supabase.auth.admin.deleteUser(ownerUserId);
      return res.status(400).json({ message: membershipError.message });
    }
    res.status(201).json({
      business,
      owner: {
        userId: ownerUserId,
        email: cleanEmail,
        existingAccount: Boolean(existingUser),
        invited: !existingUser && inviteOwner,
      },
    });
  } catch (error) {
    console.error("Platform business creation failed:", error);
    res.status(500).json({ message: "Unable to create business." });
  }
});

/**
 * Permanently deletes an archived business and everything in it (super admins only). The
 * caller must type the business slug to confirm. The deletion itself is recorded as a
 * platform-level audit event.
 */
router.delete("/businesses/:id", async (req: PlatformAdminRequest, res) => {
  try {
    if (req.platformRole !== "super_admin")
      return res
        .status(403)
        .json({ message: "Only super admins can permanently delete a business." });
    const { data: business, error } = await supabase
      .from("businesses")
      .select("id, slug, status")
      .eq("id", String(req.params.id))
      .maybeSingle();
    if (error) throw error;
    if (!business) return res.status(404).json({ message: "Business not found." });
    if (business.status !== "archived")
      return res
        .status(409)
        .json({ message: "Archive the business before deleting it permanently." });
    if (req.body?.confirmSlug !== business.slug)
      return res
        .status(400)
        .json({ message: `Type the business slug "${business.slug}" to confirm.` });
    let pool;
    try {
      pool = getEnginePool();
    } catch {
      return res
        .status(503)
        .json({ message: "Permanent deletion needs the API database connection (DATABASE_URL)." });
    }
    const result = await pool.query<{ summary: Record<string, unknown> }>(
      "select public.purge_business($1, $2) as summary",
      [business.id, req.platformUserId ?? null],
    );
    res.json({ deleted: true, summary: result.rows[0]?.summary ?? null });
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (code === "42883")
      return res.status(503).json({
        message:
          "Permanent deletion is not available until the latest database migration is applied.",
      });
    if (code === "55000")
      return res
        .status(409)
        .json({ message: "Archive the business before deleting it permanently." });
    console.error("Platform business purge failed:", error);
    res.status(500).json({ message: "Unable to delete the business." });
  }
});

router.patch("/businesses/:id", async (req, res) => {
  try {
    const { status, name, profile } = req.body ?? {};
    const updates: Record<string, unknown> = {};
    if (status !== undefined) {
      if (!["active", "suspended", "archived"].includes(status))
        return res.status(400).json({ message: "Invalid business status." });
      updates.status = status;
    }
    if (name !== undefined) {
      if (typeof name !== "string" || !name.trim() || name.trim().length > 120)
        return res.status(400).json({ message: "Business name is required." });
      updates.name = name.trim();
    }
    if (profile !== undefined) {
      const parsed = parseBusinessProfile(profile);
      if (!parsed.ok) return res.status(400).json({ message: parsed.message });
      Object.assign(updates, parsed.profile);
    }
    if (Object.keys(updates).length === 0)
      return res.status(400).json({ message: "Nothing to update." });
    const { data, error } = await supabase
      .from("businesses")
      .update(updates)
      .eq("id", String(req.params.id))
      .select(profile === undefined ? BASE_COLUMNS : BUSINESS_COLUMNS)
      .maybeSingle();
    if (missingProfileColumns(error)) return res.status(503).json({ message: PROFILE_PENDING });
    if (error) throw error;
    if (!data) return res.status(404).json({ message: "Business not found." });
    res.json({ business: data });
  } catch (error) {
    console.error("Platform business update failed:", error);
    res.status(500).json({ message: "Unable to update business." });
  }
});

const actorOf = (req: PlatformAdminRequest): Actor => ({
  userId: req.platformUserId ?? null,
  email: req.platformUserEmail ?? null,
  kind: "platform",
});

/** The business name and profile, used to fill template replies. */
async function templateContext(businessId: string): Promise<TemplateContext | null> {
  const { data, error } = await supabase
    .from("businesses")
    .select("*")
    .eq("id", businessId)
    .maybeSingle();
  if (error) throw error;
  return (data as TemplateContext | null) ?? null;
}

router.get("/businesses/:id/automation", async (req, res) => {
  try {
    res.json({ rules: await getAutomationRules(String(req.params.id)) });
  } catch (error) {
    console.error("Platform automation lookup failed:", error);
    res.status(500).json({ message: "Unable to load automation rules." });
  }
});

router.post("/businesses/:id/automation", async (req, res) => {
  try {
    const {
      name,
      description,
      enabled,
      priority,
      matchType,
      keywords,
      responseText,
      actionType,
      actionConfig,
    } = req.body ?? {};
    if (typeof name !== "string" || !name.trim())
      return res.status(400).json({ message: "Rule name is required." });
    if (matchType !== undefined && !isAutomationMatchType(matchType))
      return res.status(400).json({ message: "Unknown match type." });
    const isFallback = matchType === "fallback";
    if (
      !Array.isArray(keywords) ||
      (!isFallback && keywords.length === 0) ||
      keywords.some((k: unknown) => typeof k !== "string" || !k.trim())
    )
      return res.status(400).json({ message: "Keywords must be a non-empty array of strings." });
    const rule = await createAutomationRule({
      businessId: String(req.params.id),
      name: name.trim(),
      description: typeof description === "string" ? description.trim() : null,
      enabled: typeof enabled === "boolean" ? enabled : true,
      priority: typeof priority === "number" ? priority : 0,
      matchType,
      keywords: keywords.map((k: string) => k.trim()),
      responseText: typeof responseText === "string" ? responseText.trim() : null,
      actionType,
      actionConfig: actionConfig && typeof actionConfig === "object" ? actionConfig : {},
    });
    await recordRuleChange({
      businessId: String(req.params.id),
      rule,
      action: "created",
      actor: actorOf(req),
    });
    res.status(201).json({ rule });
  } catch (error) {
    console.error("Platform automation create failed:", error);
    res.status(500).json({ message: "Unable to create automation rule." });
  }
});

router.patch("/businesses/:id/automation/:ruleId", async (req, res) => {
  try {
    const {
      name,
      description,
      enabled,
      priority,
      matchType,
      keywords,
      responseText,
      actionType,
      actionConfig,
    } = req.body ?? {};
    if (matchType !== undefined && !isAutomationMatchType(matchType))
      return res.status(400).json({ message: "Unknown match type." });
    const before = await getAutomationRuleById(String(req.params.ruleId), String(req.params.id));
    if (!before) return res.status(404).json({ message: "Automation rule not found." });
    const nextMatchType = matchType ?? before.match_type;
    const nextKeywords: unknown = keywords ?? before.keywords;
    if (nextMatchType !== "fallback" && (!Array.isArray(nextKeywords) || nextKeywords.length === 0))
      return res.status(400).json({ message: "Add at least one keyword, or use Fallback." });
    const rule = await updateAutomationRule(before.id, String(req.params.id), {
      name: typeof name === "string" ? name.trim() : undefined,
      description: typeof description === "string" ? description.trim() : description,
      enabled,
      priority,
      matchType,
      keywords: Array.isArray(keywords) ? keywords.map((k: string) => k.trim()) : undefined,
      responseText: typeof responseText === "string" ? responseText.trim() : responseText,
      actionType,
      actionConfig,
    });
    if (!rule) return res.status(404).json({ message: "Automation rule not found." });
    const action = classifyUpdate(before, rule);
    if (action)
      await recordRuleChange({
        businessId: String(req.params.id),
        rule,
        before,
        action,
        actor: actorOf(req),
      });
    res.json({ rule });
  } catch (error) {
    console.error("Platform automation update failed:", error);
    res.status(500).json({ message: "Unable to update automation rule." });
  }
});

router.delete("/businesses/:id/automation/:ruleId", async (req, res) => {
  try {
    const rule = await deleteAutomationRule(String(req.params.ruleId), String(req.params.id));
    if (!rule) return res.status(404).json({ message: "Automation rule not found." });
    await recordRuleChange({
      businessId: String(req.params.id),
      rule: null,
      before: rule,
      action: "deleted",
      actor: actorOf(req),
    });
    res.json({ rule });
  } catch (error) {
    console.error("Platform automation delete failed:", error);
    res.status(500).json({ message: "Unable to delete automation rule." });
  }
});

router.get("/businesses/:id/automation/history", async (req, res) => {
  try {
    res.json({ changes: await listRuleChanges(String(req.params.id)) });
  } catch (error) {
    console.error("Platform automation history failed:", error);
    res.status(500).json({ message: "Unable to load the change history." });
  }
});

router.get("/businesses/:id/automation/templates", async (req, res) => {
  try {
    const business = await templateContext(String(req.params.id));
    if (!business) return res.status(404).json({ message: "Business not found." });
    const existing = new Set(
      (await getAutomationRules(String(req.params.id))).map((rule) => rule.name.toLowerCase()),
    );
    const templates = AUTOMATION_TEMPLATES.map((template) => ({
      key: template.key,
      name: template.name,
      description: template.description,
      keywords: template.keywords,
      matchType: template.matchType ?? "any",
      actionType: template.actionType,
      priority: template.priority,
      responseText: renderTemplateText(template.responseText, business),
      recommended: isRecommended(template, business.industry),
      added: existing.has(template.name.toLowerCase()),
    })).sort((a, b) => Number(b.recommended) - Number(a.recommended));
    res.json({ industry: business.industry ?? null, templates });
  } catch (error) {
    console.error("Platform automation templates failed:", error);
    res.status(500).json({ message: "Unable to load templates." });
  }
});

router.post("/businesses/:id/automation/templates", async (req, res) => {
  try {
    const keys: unknown = req.body?.keys;
    if (!Array.isArray(keys) || keys.length === 0 || keys.some((k) => typeof k !== "string"))
      return res.status(400).json({ message: "Choose at least one template." });
    const chosen = AUTOMATION_TEMPLATES.filter((template) => keys.includes(template.key));
    if (chosen.length !== new Set(keys).size)
      return res.status(400).json({ message: "Unknown template." });
    const businessId = String(req.params.id);
    const business = await templateContext(businessId);
    if (!business) return res.status(404).json({ message: "Business not found." });
    const existing = new Set(
      (await getAutomationRules(businessId)).map((rule) => rule.name.toLowerCase()),
    );
    const rules = [];
    for (const template of chosen) {
      if (existing.has(template.name.toLowerCase())) continue;
      const rule = await createAutomationRule({
        businessId,
        name: template.name,
        description: template.description,
        enabled: true,
        priority: template.priority,
        matchType: template.matchType ?? "any",
        keywords: template.keywords,
        responseText: renderTemplateText(template.responseText, business),
        actionType: template.actionType,
        actionConfig: { template: template.key },
      });
      await recordRuleChange({ businessId, rule, action: "template_applied", actor: actorOf(req) });
      rules.push(rule);
    }
    res.status(201).json({ rules, skipped: chosen.length - rules.length });
  } catch (error) {
    console.error("Platform automation template apply failed:", error);
    res.status(500).json({ message: "Unable to add the templates." });
  }
});

router.get("/automation-requests", async (req, res) => {
  try {
    const status = String(req.query.status ?? "pending");
    const statuses: readonly RequestStatus[] =
      status === "all"
        ? REQUEST_STATUSES
        : status === "pending"
          ? ["open", "in_progress"]
          : REQUEST_STATUSES.includes(status as RequestStatus)
            ? [status as RequestStatus]
            : [];
    if (statuses.length === 0) return res.status(400).json({ message: "Invalid status." });
    res.json({ requests: await listChangeRequests({ statuses }) });
  } catch (error) {
    console.error("Platform change request list failed:", error);
    res.status(500).json({ message: "Unable to load change requests." });
  }
});

router.get("/businesses/:id/automation/requests", async (req, res) => {
  try {
    res.json({ requests: await listChangeRequests({ businessId: String(req.params.id) }) });
  } catch (error) {
    console.error("Platform change request lookup failed:", error);
    res.status(500).json({ message: "Unable to load change requests." });
  }
});

router.patch("/businesses/:id/automation/requests/:requestId", async (req, res) => {
  try {
    const { status, resolutionNote } = req.body ?? {};
    if (!REQUEST_STATUSES.includes(status))
      return res.status(400).json({ message: "Invalid request status." });
    if (
      resolutionNote !== undefined &&
      resolutionNote !== null &&
      (typeof resolutionNote !== "string" || resolutionNote.length > 2000)
    )
      return res.status(400).json({ message: "Notes can be at most 2000 characters." });
    const request = await updateChangeRequest({
      businessId: String(req.params.id),
      requestId: String(req.params.requestId),
      status,
      resolutionNote: typeof resolutionNote === "string" ? resolutionNote.trim() || null : null,
      actor: actorOf(req),
    });
    if (!request) return res.status(404).json({ message: "Change request not found." });
    res.json({ request });
  } catch (error) {
    console.error("Platform change request update failed:", error);
    res.status(500).json({ message: "Unable to update the change request." });
  }
});

router.get("/businesses/:id/whatsapp", async (req, res) => {
  try {
    res.json({ channels: await listWhatsAppChannelsForBusiness(String(req.params.id)) });
  } catch (error) {
    console.error("Platform WhatsApp lookup failed:", error);
    res.status(500).json({ message: "Unable to load WhatsApp channels." });
  }
});

router.post("/businesses/:id/whatsapp", async (req, res) => {
  try {
    const {
      name,
      whatsappBusinessAccountId,
      phoneNumberId,
      accessToken,
      verifyToken,
      graphApiVersion,
    } = req.body ?? {};
    if (
      ![name, whatsappBusinessAccountId, phoneNumberId, accessToken, verifyToken].every(
        (value) => typeof value === "string" && value.trim(),
      )
    )
      return res.status(400).json({
        message:
          "Name, WhatsApp Business Account ID, phone number ID, access token and verify token are required.",
      });
    const channel = await createWhatsAppChannel({
      businessId: String(req.params.id),
      name,
      whatsappBusinessAccountId,
      phoneNumberId,
      accessToken,
      verifyToken,
      graphApiVersion,
    });
    res.status(201).json({ channel });
  } catch (error) {
    console.error("Platform WhatsApp create failed:", error);
    res.status(400).json({
      message: error instanceof Error ? error.message : "Unable to create WhatsApp channel.",
    });
  }
});

router.patch("/businesses/:id/whatsapp/:channelId", async (req, res) => {
  try {
    const {
      name,
      whatsappBusinessAccountId,
      phoneNumberId,
      accessToken,
      verifyToken,
      graphApiVersion,
      active,
    } = req.body ?? {};
    const channel = await updateWhatsAppChannel({
      businessId: String(req.params.id),
      channelId: String(req.params.channelId),
      name,
      whatsappBusinessAccountId,
      phoneNumberId,
      accessToken,
      verifyToken,
      graphApiVersion,
      active,
    });
    res.json({ channel });
  } catch (error) {
    console.error("Platform WhatsApp update failed:", error);
    res.status(400).json({
      message: error instanceof Error ? error.message : "Unable to update WhatsApp channel.",
    });
  }
});

export default router;
