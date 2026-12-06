import type { Tone } from "@/components/ui/badge";

export type StaffRole = "super_admin" | "support_admin";

export type StaffMember = {
  userId: string;
  role: StaffRole;
  email: string | null;
  name: string | null;
  addedAt: string;
  lastSignInAt: string | null;
  status: "active" | "invited" | "disabled" | "missing";
};

export const ROLE_LABEL: Record<StaffRole, string> = {
  super_admin: "Super admin",
  support_admin: "Support admin",
};

export const ROLE_HELP: Record<StaffRole, string> = {
  super_admin: "Everything, including inviting and removing staff",
  support_admin: "Businesses, onboarding and configuration; no staff management",
};

export const STAFF_STATUS: Record<StaffMember["status"], { label: string; tone: Tone }> = {
  active: { label: "Active", tone: "success" },
  invited: { label: "Invite pending", tone: "warning" },
  disabled: { label: "Disabled", tone: "neutral" },
  missing: { label: "No login", tone: "danger" },
};
