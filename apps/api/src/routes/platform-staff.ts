import { Router, type NextFunction, type Response } from "express";
import type { User } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase.js";
import { requirePlatformAdmin, type PlatformAdminRequest } from "../middleware/platform-admin.js";
import { isStaffEmail, normaliseEmail, staffEmailDomains } from "../lib/staff-email.js";

// Camluk staff (platform admins): your own profile, and staff management for super admins.
// Routes carry requirePlatformAdmin individually so this router can sit in front of the main
// platform router without authenticating every platform request twice.

const router = Router();
const ROLES = ["super_admin", "support_admin"] as const;
type StaffRole = (typeof ROLES)[number];
const BANNED_FOR = "876000h"; // ~100 years: Supabase's way to block sign-in

function requireSuperAdmin(req: PlatformAdminRequest, res: Response, next: NextFunction) {
  if (req.platformRole !== "super_admin") {
    res.status(403).json({ message: "Only super admins can manage Camluk staff." });
    return;
  }
  next();
}

/** Where invited staff set their password: the staff variant of the reset page. */
function staffInviteRedirect(origin: string | undefined): string | undefined {
  const allowed = (process.env.CORS_ORIGINS || "http://localhost:3000")
    .split(",")
    .map((value) => value.trim().replace(/\/+$/, ""))
    .filter(Boolean);
  const base = origin && allowed.includes(origin) ? origin : allowed[0];
  return base ? `${base}/reset-password?portal=staff` : undefined;
}

const displayName = (user: User | null | undefined) =>
  (user?.user_metadata?.display_name as string | undefined)?.trim() || null;

function staffView(row: { user_id: string; role: string; created_at: string }, user: User | null) {
  return {
    userId: row.user_id,
    role: row.role,
    email: user?.email ?? null,
    name: displayName(user),
    addedAt: row.created_at,
    lastSignInAt: user?.last_sign_in_at ?? null,
    status: !user
      ? "missing"
      : user.banned_until && new Date(user.banned_until) > new Date()
        ? "disabled"
        : user.last_sign_in_at
          ? "active"
          : "invited",
  };
}

async function audit(
  req: PlatformAdminRequest,
  action: string,
  targetId: string,
  metadata: Record<string, unknown>,
) {
  const { error } = await supabase.from("audit_events").insert({
    business_id: null,
    actor_type: "platform_admin",
    actor_id: req.platformUserId ?? null,
    action,
    target_type: "platform_staff",
    target_id: targetId,
    metadata,
  });
  if (error) console.error("Failed to audit staff change:", error.message);
}

async function superAdminCount(): Promise<number> {
  const { count, error } = await supabase
    .from("platform_admins")
    .select("user_id", { count: "exact", head: true })
    .eq("role", "super_admin");
  if (error) throw error;
  return count ?? 0;
}

async function findUserByEmail(email: string): Promise<User | null> {
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    const match = data.users.find((user) => user.email?.toLowerCase() === email);
    if (match) return match;
    if (data.users.length < 200) return null;
  }
  return null;
}

// --- Your own profile ------------------------------------------------------------------

router.get("/profile", requirePlatformAdmin, async (req: PlatformAdminRequest, res) => {
  try {
    const { data, error } = await supabase.auth.admin.getUserById(req.platformUserId!);
    if (error) throw error;
    const { data: row } = await supabase
      .from("platform_admins")
      .select("created_at")
      .eq("user_id", req.platformUserId!)
      .maybeSingle();
    res.json({
      profile: {
        userId: req.platformUserId,
        email: data.user?.email ?? null,
        name: displayName(data.user),
        role: req.platformRole,
        addedAt: row?.created_at ?? null,
        lastSignInAt: data.user?.last_sign_in_at ?? null,
        staffDomain: isStaffEmail(data.user?.email ?? ""),
      },
    });
  } catch (error) {
    console.error("Staff profile lookup failed:", error);
    res.status(500).json({ message: "Unable to load your profile." });
  }
});

router.patch("/profile", requirePlatformAdmin, async (req: PlatformAdminRequest, res) => {
  try {
    const name = req.body?.name;
    if (typeof name !== "string" || !name.trim() || name.trim().length > 80)
      return res.status(400).json({ message: "Enter your name (up to 80 characters)." });
    const { data: current, error: readError } = await supabase.auth.admin.getUserById(
      req.platformUserId!,
    );
    if (readError) throw readError;
    const { error } = await supabase.auth.admin.updateUserById(req.platformUserId!, {
      user_metadata: { ...(current.user?.user_metadata ?? {}), display_name: name.trim() },
    });
    if (error) throw error;
    res.json({ name: name.trim() });
  } catch (error) {
    console.error("Staff profile update failed:", error);
    res.status(500).json({ message: "Unable to update your profile." });
  }
});

// --- Staff management --------------------------------------------------------------------

router.get("/staff", requirePlatformAdmin, async (req: PlatformAdminRequest, res) => {
  try {
    const { data: rows, error } = await supabase
      .from("platform_admins")
      .select("user_id, role, created_at")
      .order("created_at", { ascending: true });
    if (error) throw error;
    const staff = await Promise.all(
      (rows ?? []).map(async (row) => {
        const { data } = await supabase.auth.admin.getUserById(row.user_id);
        return staffView(row, data?.user ?? null);
      }),
    );
    res.json({
      staff,
      allowedDomains: staffEmailDomains(),
      canManage: req.platformRole === "super_admin",
      currentUserId: req.platformUserId,
    });
  } catch (error) {
    console.error("Staff list failed:", error);
    res.status(500).json({ message: "Unable to load Camluk staff." });
  }
});

router.post(
  "/staff",
  requirePlatformAdmin,
  requireSuperAdmin,
  async (req: PlatformAdminRequest, res) => {
    try {
      const email = normaliseEmail(req.body?.email);
      const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
      const role: StaffRole = req.body?.role ?? "support_admin";
      if (!email) return res.status(400).json({ message: "Enter a valid email address." });
      const domains = staffEmailDomains();
      if (!isStaffEmail(email, domains))
        return res.status(400).json({
          message: `Staff accounts must use a Camluk email address (${domains.map((d) => `@${d}`).join(", ")}).`,
        });
      if (!name || name.length > 80)
        return res.status(400).json({ message: "Enter the staff member's name." });
      if (!ROLES.includes(role)) return res.status(400).json({ message: "Invalid staff role." });

      let user = await findUserByEmail(email);
      if (user) {
        const { data: existingStaff } = await supabase
          .from("platform_admins")
          .select("user_id")
          .eq("user_id", user.id)
          .maybeSingle();
        if (existingStaff)
          return res.status(409).json({ message: "That person is already Camluk staff." });
        const { count } = await supabase
          .from("business_memberships")
          .select("id", { count: "exact", head: true })
          .eq("user_id", user.id);
        if ((count ?? 0) > 0)
          return res.status(409).json({
            message:
              "That email is used by a business account. Staff and business logins must be separate.",
          });
      } else {
        const { data, error } = await supabase.auth.admin.inviteUserByEmail(email, {
          data: { display_name: name },
          redirectTo: staffInviteRedirect(req.get("origin")),
        });
        if (error || !data.user)
          return res
            .status(400)
            .json({ message: error?.message ?? "Unable to send the staff invite." });
        user = data.user;
      }

      const { data: row, error } = await supabase
        .from("platform_admins")
        .insert({ user_id: user.id, role })
        .select("user_id, role, created_at")
        .single();
      if (error) throw error;
      await audit(req, "platform.staff_added", user.id, { email, role });
      res.status(201).json({ staff: staffView(row, user) });
    } catch (error) {
      console.error("Staff invite failed:", error);
      res.status(500).json({ message: "Unable to add the staff member." });
    }
  },
);

router.patch(
  "/staff/:userId",
  requirePlatformAdmin,
  requireSuperAdmin,
  async (req: PlatformAdminRequest, res) => {
    try {
      const userId = String(req.params.userId);
      const role = req.body?.role;
      if (!ROLES.includes(role)) return res.status(400).json({ message: "Invalid staff role." });
      if (userId === req.platformUserId)
        return res.status(400).json({ message: "You can't change your own role." });
      const { data: current } = await supabase
        .from("platform_admins")
        .select("role")
        .eq("user_id", userId)
        .maybeSingle();
      if (!current) return res.status(404).json({ message: "Staff member not found." });
      if (
        current.role === "super_admin" &&
        role !== "super_admin" &&
        (await superAdminCount()) <= 1
      )
        return res.status(409).json({ message: "There must always be at least one super admin." });
      const { data: row, error } = await supabase
        .from("platform_admins")
        .update({ role })
        .eq("user_id", userId)
        .select("user_id, role, created_at")
        .single();
      if (error) throw error;
      await audit(req, "platform.staff_role_changed", userId, { from: current.role, to: role });
      const { data } = await supabase.auth.admin.getUserById(userId);
      res.json({ staff: staffView(row, data?.user ?? null) });
    } catch (error) {
      console.error("Staff role change failed:", error);
      res.status(500).json({ message: "Unable to change the role." });
    }
  },
);

router.post(
  "/staff/:userId/resend",
  requirePlatformAdmin,
  requireSuperAdmin,
  async (req: PlatformAdminRequest, res) => {
    try {
      const userId = String(req.params.userId);
      const { data } = await supabase.auth.admin.getUserById(userId);
      const user = data?.user;
      const { data: row } = await supabase
        .from("platform_admins")
        .select("user_id")
        .eq("user_id", userId)
        .maybeSingle();
      if (!user?.email || !row) return res.status(404).json({ message: "Staff member not found." });
      if (user.last_sign_in_at)
        return res.status(409).json({
          message: "They have already signed in. They can use “Forgot your password?” instead.",
        });
      const { error } = await supabase.auth.admin.inviteUserByEmail(user.email, {
        data: user.user_metadata,
        redirectTo: staffInviteRedirect(req.get("origin")),
      });
      if (error) return res.status(400).json({ message: error.message });
      await audit(req, "platform.staff_invite_resent", userId, { email: user.email });
      res.json({ resent: true });
    } catch (error) {
      console.error("Staff invite resend failed:", error);
      res.status(500).json({ message: "Unable to resend the invite." });
    }
  },
);

/** Removes platform access and blocks sign-in. The account is kept for the audit trail. */
router.delete(
  "/staff/:userId",
  requirePlatformAdmin,
  requireSuperAdmin,
  async (req: PlatformAdminRequest, res) => {
    try {
      const userId = String(req.params.userId);
      if (userId === req.platformUserId)
        return res.status(400).json({ message: "You can't remove your own access." });
      const { data: current } = await supabase
        .from("platform_admins")
        .select("role")
        .eq("user_id", userId)
        .maybeSingle();
      if (!current) return res.status(404).json({ message: "Staff member not found." });
      if (current.role === "super_admin" && (await superAdminCount()) <= 1)
        return res.status(409).json({ message: "There must always be at least one super admin." });
      const { error } = await supabase.from("platform_admins").delete().eq("user_id", userId);
      if (error) throw error;
      const { error: banError } = await supabase.auth.admin.updateUserById(userId, {
        ban_duration: BANNED_FOR,
      });
      if (banError) console.error("Failed to block removed staff sign-in:", banError.message);
      await audit(req, "platform.staff_removed", userId, { role: current.role });
      res.json({ removed: true });
    } catch (error) {
      console.error("Staff removal failed:", error);
      res.status(500).json({ message: "Unable to remove the staff member." });
    }
  },
);

export default router;
