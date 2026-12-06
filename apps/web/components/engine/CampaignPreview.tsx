export interface CampaignRecipient {
  prospectId: string;
  company: string;
  email: string;
  emailType: string | null;
  service: string;
  score: number | null;
  subject: string;
  body: string;
}

export interface CampaignPayload {
  name: string;
  channel: "email";
  dailySendLimit: number;
  totalSendLimit: number;
  recipients: CampaignRecipient[];
}

export function isCampaignPayload(payload: unknown): payload is CampaignPayload {
  return Boolean(
    payload &&
    typeof payload === "object" &&
    Array.isArray((payload as CampaignPayload).recipients) &&
    typeof (payload as CampaignPayload).name === "string",
  );
}

/** Human-readable view of exactly what a campaign approval covers. */
export default function CampaignPreview({ payload }: { payload: CampaignPayload }) {
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-lg border border-slate-800 bg-slate-950 p-3">
          <p className="text-xs text-slate-500">Campaign</p>
          <p className="mt-1 text-sm font-medium">{payload.name}</p>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-950 p-3">
          <p className="text-xs text-slate-500">Recipients</p>
          <p className="mt-1 text-sm font-medium">{payload.recipients.length} businesses</p>
        </div>
        <div className="rounded-lg border border-slate-800 bg-slate-950 p-3">
          <p className="text-xs text-slate-500">Sending limit</p>
          <p className="mt-1 text-sm font-medium">
            {payload.dailySendLimit} per day · {payload.totalSendLimit} in total
          </p>
        </div>
      </div>
      <p className="text-xs text-slate-400">
        These are the exact emails that will be sent. When sending is enabled, the system adds
        Camluk&apos;s contact details and an unsubscribe link to each one. Changing any email after
        approval needs a new approval.
      </p>
      <ol className="space-y-3">
        {payload.recipients.map((recipient, index) => (
          <li
            key={recipient.prospectId}
            className="rounded-lg border border-slate-800 bg-slate-950 p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
              <span>
                {index + 1}. <span className="font-medium text-slate-200">{recipient.company}</span>{" "}
                · {recipient.email}
                {recipient.emailType ? ` (${recipient.emailType})` : ""}
              </span>
              <span>
                {recipient.service}
                {recipient.score !== null ? ` · score ${recipient.score}` : ""}
              </span>
            </div>
            <p className="mt-3 text-sm font-medium">{recipient.subject}</p>
            <p className="mt-2 whitespace-pre-line text-sm leading-6 text-slate-300">
              {recipient.body}
            </p>
          </li>
        ))}
      </ol>
    </div>
  );
}
