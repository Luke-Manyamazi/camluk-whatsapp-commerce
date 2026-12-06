import type { Queryable } from "../db.js";
import { recordAudit } from "../governance/audit.js";

/**
 * An interested reply becomes a customer and a lead in the CRM, so the sales team works
 * it like any other enquiry. Reuses an existing customer with the same email or phone.
 */
export async function promoteToCrm(
  db: Queryable,
  input: {
    businessId: string;
    prospectId: string;
    campaignId: string | null;
    email: string;
    excerpt: string;
  },
): Promise<{ customerId: string; leadId: string }> {
  const { rows: prospects } = await db.query<{
    name: string;
    phone: string | null;
    service_category: string | null;
    campaign_name: string | null;
  }>(
    `select p.name,
            coalesce(p.phone, (select c.phone from public.prospect_contacts c
              where c.business_id = p.business_id and c.prospect_company_id = p.id and c.phone is not null
              order by c.created_at limit 1)) as phone,
            (select s.category from public.prospect_offer_matches om
               join public.services s on s.business_id = om.business_id and s.id = om.service_id
              where om.business_id = p.business_id and om.prospect_company_id = p.id
              order by om.created_at desc limit 1) as service_category,
            (select name from public.prospect_campaigns where business_id = p.business_id and id = $3) as campaign_name
       from public.prospect_companies p where p.business_id = $1 and p.id = $2`,
    [input.businessId, input.prospectId, input.campaignId],
  );
  const prospect = prospects[0];
  const email = input.email.trim().toLowerCase();

  const existing = await db.query<{ id: string }>(
    `select id from public.customers
      where business_id = $1 and (lower(email) = $2 or ($3::text is not null and phone = $3))
      order by created_at limit 1`,
    [input.businessId, email, prospect?.phone ?? null],
  );
  let customerId = existing.rows[0]?.id;
  if (!customerId) {
    // Phone is unique per business; leave it out if another customer already has it.
    const created = await db.query<{ id: string }>(
      `insert into public.customers (business_id, name, email, phone, tags, notes)
       values ($1, $2, $3,
               case when $4::text is null or exists (select 1 from public.customers
                     where business_id = $1 and phone = $4) then null else $4 end,
               array['outreach'], $5)
       returning id`,
      [
        input.businessId,
        prospect?.name ?? email,
        email,
        prospect?.phone ?? null,
        `Replied to outreach${prospect?.campaign_name ? ` (${prospect.campaign_name})` : ""}.`,
      ],
    );
    customerId = created.rows[0].id;
  }
  const lead = await db.query<{ id: string }>(
    `insert into public.leads (business_id, customer_id, service_category, status, notes)
     values ($1, $2, $3, 'new', $4) returning id`,
    [
      input.businessId,
      customerId,
      prospect?.service_category ?? null,
      `Interested reply to outreach${prospect?.campaign_name ? ` "${prospect.campaign_name}"` : ""}:\n\n${input.excerpt.slice(0, 1500)}`,
    ],
  );
  await recordAudit(db, {
    businessId: input.businessId,
    actorType: "system",
    action: "outreach.promoted_to_crm",
    targetType: "lead",
    targetId: lead.rows[0].id,
    metadata: { prospectId: input.prospectId, customerId },
  });
  return { customerId, leadId: lead.rows[0].id };
}
