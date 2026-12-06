import type { Tone } from "@/components/ui/badge";

export type ChangeRequest = {
  id: string;
  business_id: string;
  business_name?: string | null;
  rule_id: string | null;
  requester_email: string | null;
  message: string;
  status: "open" | "in_progress" | "done" | "declined";
  resolution_note: string | null;
  resolved_at: string | null;
  created_at: string;
  updated_at: string;
};

export type RuleChange = {
  id: string;
  rule_id: string | null;
  rule_name: string;
  action:
    | "created"
    | "updated"
    | "deleted"
    | "enabled"
    | "disabled"
    | "reply_edited"
    | "template_applied";
  actor_email: string | null;
  actor_kind: "platform" | "business";
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  created_at: string;
};

export const REQUEST_STATUS: Record<ChangeRequest["status"], { label: string; tone: Tone }> = {
  open: { label: "Open", tone: "warning" },
  in_progress: { label: "In progress", tone: "info" },
  done: { label: "Done", tone: "success" },
  declined: { label: "Declined", tone: "neutral" },
};

export const CHANGE_ACTION: Record<RuleChange["action"], { label: string; tone: Tone }> = {
  created: { label: "Created", tone: "success" },
  template_applied: { label: "Added from template", tone: "brand" },
  updated: { label: "Edited", tone: "info" },
  reply_edited: { label: "Reply edited", tone: "violet" },
  enabled: { label: "Resumed", tone: "success" },
  disabled: { label: "Paused", tone: "warning" },
  deleted: { label: "Deleted", tone: "danger" },
};

const FIELD_LABELS: Record<string, string> = {
  name: "Name",
  description: "Description",
  enabled: "Status",
  priority: "Priority",
  match_type: "Matching",
  keywords: "Keywords",
  response_text: "Reply",
  action_type: "Action",
};

const show = (key: string, value: unknown): string => {
  if (value === null || value === undefined || value === "") return "—";
  if (key === "enabled") return value ? "Active" : "Paused";
  if (Array.isArray(value)) return value.join(", ");
  return String(value).replaceAll("_", " ");
};

/** The fields that differ between two rule snapshots, ready to display. */
export function diffSnapshots(before: RuleChange["before"], after: RuleChange["after"]) {
  if (!before || !after) return [];
  return Object.keys(FIELD_LABELS)
    .filter((key) => JSON.stringify(before[key]) !== JSON.stringify(after[key]))
    .map((key) => ({
      key,
      label: FIELD_LABELS[key],
      from: show(key, before[key]),
      to: show(key, after[key]),
    }));
}

export function timeAgo(iso: string): string {
  const seconds = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (seconds < 60) return "just now";
  const units: [number, string][] = [
    [60 * 60 * 24 * 30, "mo"],
    [60 * 60 * 24, "d"],
    [60 * 60, "h"],
    [60, "m"],
  ];
  for (const [size, unit] of units)
    if (seconds >= size) return `${Math.floor(seconds / size)}${unit} ago`;
  return "just now";
}
