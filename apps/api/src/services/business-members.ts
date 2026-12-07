import { z } from "zod";

// Rules for managing who can use a business workspace. Platform staff manage members;
// the routes in routes/platform-members.ts wrap these decisions with data access and
// audit logging. Kept free of I/O so the rules are unit-tested.

/** Roles a platform admin can grant. Ownership is set when the business is created. */
export const MEMBER_ROLES = ["admin", "member"] as const;
export type MemberRole = (typeof MEMBER_ROLES)[number];

export const addMemberSchema = z
  .object({
    email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
    role: z.enum(MEMBER_ROLES),
    name: z.string().trim().max(80).optional(),
  })
  .strict();

export const updateMemberSchema = z.object({ role: z.enum(MEMBER_ROLES) }).strict();

export type Decision<T extends object = object> =
  ({ ok: true } & T) | { ok: false; status: 400 | 404 | 409; message: string };

/**
 * Adding someone by email: link an existing account, or invite a new one. Staff and
 * business logins stay separate (the same rule as staff invites and "Create business").
 */
export function decideAddMember(input: {
  userExists: boolean;
  isStaff: boolean;
  alreadyMember: boolean;
}): Decision<{ action: "link" | "invite" }> {
  if (input.isStaff)
    return {
      ok: false,
      status: 409,
      message:
        "That email is a Camluk staff login. Staff and business logins must be separate: use a different email.",
    };
  if (input.alreadyMember)
    return { ok: false, status: 409, message: "That person is already a member of this business." };
  return { ok: true, action: input.userExists ? "link" : "invite" };
}

const OWNER_LOCKED =
  "The owner can't be changed or removed here. Ownership transfer is a separate step.";

export function decideRoleChange(
  currentRole: string | null,
  nextRole: MemberRole,
): Decision<{ changed: boolean }> {
  if (!currentRole) return { ok: false, status: 404, message: "Member not found." };
  if (currentRole === "owner") return { ok: false, status: 400, message: OWNER_LOCKED };
  return { ok: true, changed: currentRole !== nextRole };
}

export function decideRemoval(currentRole: string | null): Decision {
  if (!currentRole) return { ok: false, status: 404, message: "Member not found." };
  if (currentRole === "owner") return { ok: false, status: 400, message: OWNER_LOCKED };
  return { ok: true };
}

export type MemberStatus = "active" | "invited" | "missing";

/** "invited" until the person has signed in at least once. */
export function memberStatus(
  user: { last_sign_in_at?: string | null } | null | undefined,
): MemberStatus {
  if (!user) return "missing";
  return user.last_sign_in_at ? "active" : "invited";
}
