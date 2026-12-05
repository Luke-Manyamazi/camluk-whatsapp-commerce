import { supabase } from "../lib/supabase.js";

export interface TenantReferences {
  customerId?: unknown;
  conversationId?: unknown;
  messageId?: unknown;
}

export type ReferenceCheck =
  | { ok: true; customerId?: string; conversationId?: string; messageId?: string }
  | { ok: false; status: 400 | 404; message: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Pure shape validation for optional ID references supplied by a client. */
export function parseReferenceIds(input: TenantReferences): ReferenceCheck {
  const parsed: { customerId?: string; conversationId?: string; messageId?: string } = {};
  for (const key of ["customerId", "conversationId", "messageId"] as const) {
    const value = input[key];
    if (value === undefined || value === null || value === "") continue;
    if (typeof value !== "string" || !UUID.test(value)) {
      return { ok: false, status: 400, message: `${key} must be a valid ID.` };
    }
    parsed[key] = value;
  }
  return { ok: true, ...parsed };
}

/**
 * Verifies that every supplied ID belongs to the given business. Client-supplied IDs
 * must never be written to tenant tables on trust: a foreign key alone would accept
 * another tenant's row.
 */
export async function verifyTenantReferences(
  businessId: string,
  input: TenantReferences,
): Promise<ReferenceCheck> {
  const parsed = parseReferenceIds(input);
  if (!parsed.ok) return parsed;
  const notFound = { ok: false, status: 404, message: "Referenced record not found." } as const;

  if (parsed.customerId) {
    const { data, error } = await supabase
      .from("customers")
      .select("id")
      .eq("id", parsed.customerId)
      .eq("business_id", businessId)
      .maybeSingle();
    if (error) throw new Error(`Failed to verify customer: ${error.message}`);
    if (!data) return notFound;
  }

  if (parsed.conversationId) {
    const { data, error } = await supabase
      .from("conversations")
      .select("id")
      .eq("id", parsed.conversationId)
      .eq("business_id", businessId)
      .maybeSingle();
    if (error) throw new Error(`Failed to verify conversation: ${error.message}`);
    if (!data) return notFound;
  }

  if (parsed.messageId) {
    const { data, error } = await supabase
      .from("messages")
      .select("id, conversation_id, conversations!inner(business_id)")
      .eq("id", parsed.messageId)
      .eq("conversations.business_id", businessId)
      .maybeSingle();
    if (error) throw new Error(`Failed to verify message: ${error.message}`);
    if (!data) return notFound;
    if (parsed.conversationId && data.conversation_id !== parsed.conversationId) return notFound;
  }

  return parsed;
}
