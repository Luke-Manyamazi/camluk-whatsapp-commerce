export interface CampaignSummary {
  id: string;
  name: string;
  summary: string;
  status: string;
  daily_send_limit: number;
  total_send_limit: number;
  objective_id: string | null;
  created_at: string;
  recipients: number;
  scheduled: number;
  sent: number;
  failed: number;
  replied: number;
  interested: number;
  optedOut: number;
  bounced: number;
}

export interface CampaignMessage {
  id: string;
  step: number;
  to_email: string;
  subject: string;
  status: string;
  status_reason: string | null;
  test_delivery: boolean;
  scheduled_for: string;
  sent_at: string | null;
  prospect_company_id: string;
  company: string;
  stage: string;
}

export interface OutreachEvent {
  id: string;
  type: string;
  from_email: string | null;
  subject: string | null;
  body_excerpt: string | null;
  classification: string | null;
  classified_by: string | null;
  handled: boolean;
  received_at: string;
  company: string | null;
  campaign?: string | null;
  campaign_id?: string | null;
}

export const REPLY_CLASSES = [
  { value: "interested", label: "Interested" },
  { value: "not_now", label: "Not now" },
  { value: "wrong_person", label: "Wrong person" },
  { value: "not_interested", label: "Not interested" },
  { value: "unsubscribe", label: "Unsubscribe" },
] as const;

export function rate(part: number, whole: number) {
  return whole > 0 ? `${Math.round((part / whole) * 100)}%` : "—";
}
