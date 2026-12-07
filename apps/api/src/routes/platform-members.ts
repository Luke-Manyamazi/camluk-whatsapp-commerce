import { Router, type Response } from "express";
import type { User } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase.js";
import { findUserByEmail, inviteRedirect } from "../lib/auth-users.js";
import { requirePlatformAdmin, type PlatformAdminRequest } from "../middleware/platform-admin.js";
import {
  addMemberSchema,
  decideAddMember,
  decideRemoval,
  decideRoleChange,
  memberStatus,
  updateMemberSchema,
  type Decision,
} from "../services/business-members.js";

// Platform staff manage who can use a business workspace (audit finding F4). Every change
// is written to audit_events against the business, so it is attributable. Routes carry
// requirePlatformAdmin individually (like platform-staff) so this router can sit in front
// of the main platform router without authenticating every platform request twice.

const router = Router();

type MemberRow = { id: string; user_id: string; role: string; created_at: string };

const displayName = (user: User | null | undefined) =>
  (user?.user_metadata?.display_name as string | undefined)?.trim() || null;

export function memberView(row: MemberRow, user: User | null) {
  return {
    ...row,
    email: user?.email ?? null,
    name: displayName(user),
    status: memberStatus(user),
    last_sign_in_at: user?.last_sign_in_at ?? null,
  };
}

async function audit(
  req: PlatformAdminRequest,
  businessId: string,
  action: string,
  targetId: string,
  metadata: Record<string, unknown>,
) {
  const { error } = await supabase.from("audit_events").insert({
    business_id: businessId,
    actor_type: "platform_admin",
    actor_id: req.platformUserId ?? null,
    action,
    target_type: "business_member",
    target_id: targetId,
    metadata,
  });
  if (error) console.error("Failed to audit member change:", error.message);
}

/** Sends the refusal and returns true when a decision says no. */
function refuse(res: Response, decision: Decision): boolean {
  if (decision.ok) return false;
  res.status(decision.status).json({ message: decision.message });
  return true;
}

async function loadBusiness(businessId: string) {
  const { data, error } = await supabase
    .from("businesses")
    .select("id, status")
    .eq("id", businessId)
    .maybeSingle();
  if (error) throw error;
  return data as { id: string; status: string } | null;
}

async function loadMember(businessId: string, memberId: string) {
  const { data, error } = await supabase
    .from("business_memberships")
    .select("id, user_id, role, created_at")
    .eq("id", memberId)
    .eq("business_id", businessId)
    .maybeSingle();
  if (error) throw error;
  return data as MemberRow | null;
}

async function isStaffUser(userId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from("platform_admins")
    .select("user_id")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  return Boolean(data);
}

router.post(
  "/businesses/:id/members",
  requirePlatformAdmin,
  async (req: PlatformAdminRequest, res) => {
    try {
      const businessId = String(req.params.id);
      const parsed = addMemberSchema.safeParse(req.body ?? {});
      if (!parsed.success)
        return res
          .status(400)
          .json({ message: "Enter a valid email and choose Admin or Member as the role." });
      const { email, role, name } = parsed.data;

      const business = await loadBusiness(businessId);
      if (!business) return res.status(404).json({ message: "Business not found." });
      if (business.status === "archived")
        return res.status(400).json({ message: "This business is archived. Restore it first." });

      let user = await findUserByEmail(email);
      let alreadyMember = false;
      if (user) {
        const { data: existing, error } = await supabase
          .from("business_memberships")
          .select("id")
          .eq("business_id", businessId)
          .eq("user_id", user.id)
          .maybeSingle();
        if (error) throw error;
        alreadyMember = Boolean(existing);
      }
      const decision = decideAddMember({
        userExists: Boolean(user),
        isStaff: user ? await isStaffUser(user.id) : false,
        alreadyMember,
      });
      if (!decision.ok) return refuse(res, decision);

      if (decision.action === "invite" || !user) {
        const { data, error } = await supabase.auth.admin.inviteUserByEmail(email, {
          data: name ? { display_name: name } : undefined,
          redirectTo: inviteRedirect(req.get("origin")),
        });
        if (error || !data.user)
          return res.status(400).json({ message: error?.message ?? "Unable to send the invite." });
        user = data.user;
      }

      const { data: row, error } = await supabase
        .from("business_memberships")
        .insert({ business_id: businessId, user_id: user.id, role })
        .select("id, user_id, role, created_at")
        .single();
      if (error) throw error;
      const member = row as MemberRow;
      await audit(req, businessId, "platform.member_added", member.id, {
        email,
        role,
        invited: decision.action === "invite",
      });
      res.status(201).json({ member: memberView(member, user) });
    } catch (error) {
      console.error("Platform member creation failed:", error);
      res.status(500).json({ message: "Unable to add member." });
    }
  },
);

router.patch(
  "/businesses/:id/members/:memberId",
  requirePlatformAdmin,
  async (req: PlatformAdminRequest, res) => {
    try {
      const businessId = String(req.params.id);
      const memberId = String(req.params.memberId);
      const parsed = updateMemberSchema.safeParse(req.body ?? {});
      if (!parsed.success)
        return res.status(400).json({ message: "Role must be Admin or Member." });
      const member = await loadMember(businessId, memberId);
      const decision = decideRoleChange(member?.role ?? null, parsed.data.role);
      if (!decision.ok || !member) return refuse(res, decision);
      if (decision.changed) {
        const { error } = await supabase
          .from("business_memberships")
          .update({ role: parsed.data.role })
          .eq("id", memberId)
          .eq("business_id", businessId);
        if (error) throw error;
        await audit(req, businessId, "platform.member_role_changed", memberId, {
          from: member.role,
          to: parsed.data.role,
        });
      }
      res.json({ success: true });
    } catch (error) {
      console.error("Platform member update failed:", error);
      res.status(500).json({ message: "Unable to update member." });
    }
  },
);

router.post(
  "/businesses/:id/members/:memberId/resend",
  requirePlatformAdmin,
  async (req: PlatformAdminRequest, res) => {
    try {
      const businessId = String(req.params.id);
      const memberId = String(req.params.memberId);
      const member = await loadMember(businessId, memberId);
      if (!member) return res.status(404).json({ message: "Member not found." });
      const { data, error: userError } = await supabase.auth.admin.getUserById(member.user_id);
      if (userError) throw userError;
      if (!data.user?.email) return res.status(404).json({ message: "Member not found." });
      if (memberStatus(data.user) !== "invited")
        return res.status(400).json({ message: "This person has already signed in." });
      const { error } = await supabase.auth.admin.inviteUserByEmail(data.user.email, {
        redirectTo: inviteRedirect(req.get("origin")),
      });
      if (error) return res.status(400).json({ message: error.message });
      await audit(req, businessId, "platform.member_invite_resent", memberId, {
        email: data.user.email,
      });
      res.json({ success: true });
    } catch (error) {
      console.error("Platform member invite resend failed:", error);
      res.status(500).json({ message: "Unable to resend the invite." });
    }
  },
);

router.delete(
  "/businesses/:id/members/:memberId",
  requirePlatformAdmin,
  async (req: PlatformAdminRequest, res) => {
    try {
      const businessId = String(req.params.id);
      const memberId = String(req.params.memberId);
      const member = await loadMember(businessId, memberId);
      const decision = decideRemoval(member?.role ?? null);
      if (!decision.ok || !member) return refuse(res, decision);
      const { error } = await supabase
        .from("business_memberships")
        .delete()
        .eq("id", memberId)
        .eq("business_id", businessId);
      if (error) throw error;
      await audit(req, businessId, "platform.member_removed", memberId, {
        user_id: member.user_id,
        role: member.role,
      });
      res.json({ success: true });
    } catch (error) {
      console.error("Platform member removal failed:", error);
      res.status(500).json({ message: "Unable to remove member." });
    }
  },
);

export default router;
