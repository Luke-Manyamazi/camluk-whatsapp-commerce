import { z } from "zod";
import type { Queryable } from "../db.js";

function isTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export const outreachSettingsSchema = z
  .object({
    enabled: z.boolean(),
    testMode: z.boolean(),
    testRecipient: z.string().trim().email().max(254).nullable(),
    senderName: z.string().trim().max(120),
    postalAddress: z.string().trim().max(300),
    timezone: z.string().trim().refine(isTimeZone, "Unknown time zone"),
    windowStartHour: z.number().int().min(0).max(23),
    windowEndHour: z.number().int().min(1).max(24),
    sendDays: z.array(z.number().int().min(0).max(6)).min(1).max(7),
  })
  .strict()
  .refine((s) => s.windowEndHour > s.windowStartHour, {
    message: "The sending window must end after it starts.",
    path: ["windowEndHour"],
  })
  .refine((s) => !s.enabled || !s.testMode || Boolean(s.testRecipient), {
    message: "Test mode needs a test recipient.",
    path: ["testRecipient"],
  })
  .refine((s) => !s.enabled || (s.senderName.length > 0 && s.postalAddress.length > 0), {
    message: "Every email must show who sent it: set the sender name and postal address.",
    path: ["postalAddress"],
  });

export type OutreachSettings = z.infer<typeof outreachSettingsSchema>;

export const DEFAULT_OUTREACH_SETTINGS: OutreachSettings = {
  enabled: false,
  testMode: true,
  testRecipient: null,
  senderName: "",
  postalAddress: "",
  timezone: "Africa/Harare",
  windowStartHour: 8,
  windowEndHour: 17,
  sendDays: [1, 2, 3, 4, 5],
};

interface SettingsRow {
  enabled: boolean;
  test_mode: boolean;
  test_recipient: string | null;
  sender_name: string;
  postal_address: string;
  timezone: string;
  window_start_hour: number;
  window_end_hour: number;
  send_days: number[];
}

export async function loadOutreachSettings(
  db: Queryable,
  businessId: string,
): Promise<{ settings: OutreachSettings; isDefault: boolean }> {
  const { rows } = await db.query<SettingsRow>(
    "select * from public.business_outreach_settings where business_id = $1",
    [businessId],
  );
  const row = rows[0];
  if (!row) return { settings: DEFAULT_OUTREACH_SETTINGS, isDefault: true };
  return {
    isDefault: false,
    settings: {
      enabled: row.enabled,
      testMode: row.test_mode,
      testRecipient: row.test_recipient,
      senderName: row.sender_name,
      postalAddress: row.postal_address,
      timezone: row.timezone,
      windowStartHour: row.window_start_hour,
      windowEndHour: row.window_end_hour,
      sendDays: row.send_days,
    },
  };
}

export async function saveOutreachSettings(
  db: Queryable,
  businessId: string,
  settings: OutreachSettings,
  userId: string,
): Promise<void> {
  await db.query(
    `insert into public.business_outreach_settings
       (business_id, enabled, test_mode, test_recipient, sender_name, postal_address, timezone,
        window_start_hour, window_end_hour, send_days, updated_by)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
     on conflict (business_id) do update set
       enabled = excluded.enabled, test_mode = excluded.test_mode,
       test_recipient = excluded.test_recipient, sender_name = excluded.sender_name,
       postal_address = excluded.postal_address, timezone = excluded.timezone,
       window_start_hour = excluded.window_start_hour, window_end_hour = excluded.window_end_hour,
       send_days = excluded.send_days, updated_by = excluded.updated_by`,
    [
      businessId,
      settings.enabled,
      settings.testMode,
      settings.testRecipient,
      settings.senderName,
      settings.postalAddress,
      settings.timezone,
      settings.windowStartHour,
      settings.windowEndHour,
      [...new Set(settings.sendDays)].sort(),
      userId,
    ],
  );
}
