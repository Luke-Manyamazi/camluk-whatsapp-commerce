const styles: Record<string, string> = {
  planning: "bg-slate-500/10 text-slate-300",
  queued: "bg-slate-500/10 text-slate-300",
  waiting: "bg-slate-500/10 text-slate-300",
  running: "bg-blue-500/10 text-blue-300",
  awaiting_approval: "bg-amber-500/10 text-amber-300",
  pending: "bg-amber-500/10 text-amber-300",
  succeeded: "bg-emerald-500/10 text-emerald-300",
  completed: "bg-emerald-500/10 text-emerald-300",
  approved: "bg-emerald-500/10 text-emerald-300",
  failed: "bg-red-500/10 text-red-300",
  dead: "bg-red-500/10 text-red-300",
  rejected: "bg-red-500/10 text-red-300",
  cancelled: "bg-slate-500/10 text-slate-400",
  candidate: "bg-slate-500/10 text-slate-300",
  researched: "bg-blue-500/10 text-blue-300",
  qualified: "bg-emerald-500/10 text-emerald-300",
  disqualified: "bg-slate-500/10 text-slate-400",
  converted: "bg-emerald-500/10 text-emerald-300",
  draft: "bg-slate-500/10 text-slate-300",
  proposed: "bg-amber-500/10 text-amber-300",
  expired: "bg-slate-500/10 text-slate-400",
  superseded: "bg-slate-500/10 text-slate-400",
  triggered: "bg-blue-500/10 text-blue-300",
  timed_out: "bg-red-500/10 text-red-300",
  connected: "bg-emerald-500/10 text-emerald-300",
  not_configured: "bg-amber-500/10 text-amber-300",
  off: "bg-slate-500/10 text-slate-400",
  test_mode: "bg-amber-500/10 text-amber-300",
  live: "bg-emerald-500/10 text-emerald-300",
  scheduled: "bg-slate-500/10 text-slate-300",
  sending: "bg-blue-500/10 text-blue-300",
  sent: "bg-emerald-500/10 text-emerald-300",
  unconfirmed: "bg-amber-500/10 text-amber-300",
  bounced: "bg-red-500/10 text-red-300",
  complained: "bg-red-500/10 text-red-300",
  active: "bg-blue-500/10 text-blue-300",
};

export default function StatusBadge({ status }: { status: string }) {
  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${styles[status] ?? styles.queued}`}
    >
      {status.replace(/_/g, " ")}
    </span>
  );
}
