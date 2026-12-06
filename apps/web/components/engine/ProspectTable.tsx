import Link from "next/link";
import type { ProspectSummary } from "@/lib/engine";
import StatusBadge from "./StatusBadge";

export default function ProspectTable({ prospects }: { prospects: ProspectSummary[] }) {
  if (prospects.length === 0) {
    return <p className="p-6 text-sm text-slate-400">No prospects yet.</p>;
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[720px] text-left text-sm">
        <thead className="border-b border-slate-800 text-xs uppercase tracking-wide text-slate-500">
          <tr>
            <th className="px-5 py-3 font-medium">Business</th>
            <th className="px-5 py-3 font-medium">What we know</th>
            <th className="px-5 py-3 font-medium">Evidence</th>
            <th className="px-5 py-3 font-medium">Contacts</th>
            <th className="px-5 py-3 font-medium">Status</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-800">
          {prospects.map((prospect) => (
            <tr key={prospect.id} className="hover:bg-slate-800/40">
              <td className="px-5 py-4 align-top">
                <Link
                  href={`/engine/prospects/${prospect.id}`}
                  className="font-medium hover:underline"
                >
                  {prospect.name}
                </Link>
                <p className="mt-1 text-xs text-slate-500">
                  {[prospect.primary_domain, prospect.city, prospect.industry]
                    .filter(Boolean)
                    .join(" · ") || "No website"}
                </p>
              </td>
              <td className="max-w-md px-5 py-4 align-top text-slate-300">
                <p className="line-clamp-2">{prospect.summary ?? "Not researched yet."}</p>
              </td>
              <td className="px-5 py-4 align-top text-slate-300">{prospect.evidence_count}</td>
              <td className="px-5 py-4 align-top text-slate-300">{prospect.contact_count}</td>
              <td className="px-5 py-4 align-top">
                <StatusBadge status={prospect.status} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
