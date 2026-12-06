import { Router, type Request, type Response } from "express";
import { requireAuth, requireManager, type AuthenticatedRequest } from "../middleware/auth.js";
import {
  getAutomationRuleById,
  getAutomationRules,
  updateAutomationRule,
} from "../services/automation.js";
import {
  createChangeRequest,
  listChangeRequests,
  recordRuleChange,
} from "../services/automation-governance.js";
import { evaluateAutomationRules } from "../services/automation-engine.js";
import { executeAutomationAction } from "../services/automation-actions.js";
import { supabase } from "../lib/supabase.js";
import { verifyTenantReferences } from "../services/tenant-references.js";
const router = Router();
router.post("/test", requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const { message } = req.body;
    if (typeof message !== "string" || !message.trim())
      return res.status(400).json({ error: "Bad Request", message: "Message is required." });
    res.json({ input: message, ...(await evaluateAutomationRules(req.auth!.businessId, message)) });
  } catch (error) {
    console.error("Failed to test automation rules:", error);
    res
      .status(500)
      .json({ error: "Internal Server Error", message: "Failed to evaluate automation rules." });
  }
});
// Executing automation runs real actions (lead creation, status changes), so it is limited
// to owners/admins, and every referenced ID must belong to the caller's business.
router.post("/execute", requireAuth, requireManager, async (req: AuthenticatedRequest, res) => {
  try {
    const { message } = req.body ?? {};
    if (typeof message !== "string" || !message.trim())
      return res.status(400).json({ error: "Bad Request", message: "Message is required." });
    const references = await verifyTenantReferences(req.auth!.businessId, req.body ?? {});
    if (!references.ok)
      return res.status(references.status).json({
        error: references.status === 400 ? "Bad Request" : "Not Found",
        message: references.message,
      });
    const { customerId, conversationId, messageId } = references;
    const match = await evaluateAutomationRules(req.auth!.businessId, message);
    if (!match.matched) {
      const { error: logError } = await supabase.from("automation_logs").insert({
        business_id: req.auth!.businessId,
        conversation_id: conversationId ?? null,
        message_id: messageId ?? null,
        input_text: message,
        matched: false,
      });
      if (logError) console.error("Failed to write automation log:", logError);
      return res.json({
        input: message,
        matched: false,
        actionExecuted: false,
        result: { message: "No automation rule matched." },
      });
    }
    const actionResult = await executeAutomationAction(match, {
      businessId: req.auth!.businessId,
      customerId,
      conversationId,
      messageId,
      inputText: message,
    });
    const { error: logError } = await supabase.from("automation_logs").insert({
      business_id: req.auth!.businessId,
      rule_id: match.rule?.id ?? null,
      conversation_id: conversationId ?? null,
      message_id: messageId ?? null,
      input_text: message,
      matched: true,
      response_text: match.responseText,
      action_type: match.actionType,
      action_result: actionResult.result,
    });
    if (logError) console.error("Failed to write automation log:", logError);
    res.json({
      input: message,
      matched: true,
      rule: match.rule,
      responseText: match.responseText,
      actionType: match.actionType,
      actionExecuted: actionResult.success,
      actionResult,
    });
  } catch (error) {
    console.error("Failed to execute automation:", error);
    res
      .status(500)
      .json({ error: "Internal Server Error", message: "Failed to execute automation." });
  }
});
router.get("/rules", requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    res.json({ rules: await getAutomationRules(req.auth!.businessId) });
  } catch (error) {
    console.error("Failed to fetch automation rules:", error);
    res
      .status(500)
      .json({ error: "Internal Server Error", message: "Failed to fetch automation rules." });
  }
});
router.get("/rules/:id", requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const rule = await getAutomationRuleById(String(req.params.id), req.auth!.businessId);
    if (!rule)
      return res.status(404).json({ error: "Not Found", message: "Automation rule not found." });
    res.json({ rule });
  } catch (error) {
    console.error("Failed to fetch automation rule:", error);
    res
      .status(500)
      .json({ error: "Internal Server Error", message: "Failed to fetch automation rule." });
  }
});
// Rules are managed by the EzGro team (Camluk staff) through the platform API. Businesses can read them, edit
// the wording of a rule's reply, and send change requests; nothing else is writable here.
const MANAGED_MESSAGE =
  "Automation rules are managed by the EzGro team. Edit a reply's wording, or send the EzGro team a change request.";
const managed = (_req: Request, res: Response) => {
  res.status(403).json({ error: "Forbidden", message: MANAGED_MESSAGE });
};
router.post("/rules", requireAuth, managed);
router.post("/rules/:id/duplicate", requireAuth, managed);
router.patch("/rules/:id", requireAuth, managed);
router.delete("/rules/:id", requireAuth, managed);

const MAX_REPLY = 1000;
router.patch(
  "/rules/:id/reply",
  requireAuth,
  requireManager,
  async (req: AuthenticatedRequest, res) => {
    try {
      const { responseText } = req.body ?? {};
      if (typeof responseText !== "string" || !responseText.trim())
        return res.status(400).json({ error: "Bad Request", message: "Reply text is required." });
      if (responseText.trim().length > MAX_REPLY)
        return res.status(400).json({
          error: "Bad Request",
          message: `Replies can be at most ${MAX_REPLY} characters.`,
        });
      const businessId = req.auth!.businessId;
      const before = await getAutomationRuleById(String(req.params.id), businessId);
      if (!before)
        return res.status(404).json({ error: "Not Found", message: "Automation rule not found." });
      if (!before.response_text)
        return res.status(403).json({
          error: "Forbidden",
          message: "This rule has no customer reply. Ask the EzGro team to add one.",
        });
      const rule = await updateAutomationRule(before.id, businessId, {
        responseText: responseText.trim(),
      });
      if (rule && rule.response_text !== before.response_text)
        await recordRuleChange({
          businessId,
          rule,
          before,
          action: "reply_edited",
          actor: { userId: req.auth!.userId, email: req.auth!.email ?? null, kind: "business" },
        });
      res.json({ rule });
    } catch (error) {
      console.error("Failed to update automation reply:", error);
      res
        .status(500)
        .json({ error: "Internal Server Error", message: "Failed to update the reply." });
    }
  },
);

router.get("/requests", requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    res.json({ requests: await listChangeRequests({ businessId: req.auth!.businessId }) });
  } catch (error) {
    console.error("Failed to list automation change requests:", error);
    res
      .status(500)
      .json({ error: "Internal Server Error", message: "Failed to load change requests." });
  }
});

router.post("/requests", requireAuth, requireManager, async (req: AuthenticatedRequest, res) => {
  try {
    const { message, ruleId } = req.body ?? {};
    if (typeof message !== "string" || !message.trim())
      return res
        .status(400)
        .json({ error: "Bad Request", message: "Describe the change you need." });
    if (message.trim().length > 2000)
      return res
        .status(400)
        .json({ error: "Bad Request", message: "Requests can be at most 2000 characters." });
    const businessId = req.auth!.businessId;
    let rule: string | null = null;
    if (ruleId !== undefined && ruleId !== null) {
      const found =
        typeof ruleId === "string" ? await getAutomationRuleById(ruleId, businessId) : null;
      if (!found)
        return res.status(404).json({ error: "Not Found", message: "Automation rule not found." });
      rule = found.id;
    }
    const request = await createChangeRequest({
      businessId,
      ruleId: rule,
      message: message.trim(),
      actor: { userId: req.auth!.userId, email: req.auth!.email ?? null, kind: "business" },
    });
    res.status(201).json({ request });
  } catch (error) {
    console.error("Failed to create automation change request:", error);
    res
      .status(500)
      .json({ error: "Internal Server Error", message: "Failed to send the change request." });
  }
});
export default router;
