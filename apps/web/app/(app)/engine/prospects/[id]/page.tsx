"use client";

import Link from "next/link";
import { use } from "react";
import { useQuery } from "@tanstack/react-query";
import StatusBadge from "@/components/engine/StatusBadge";
import { apiFetch } from "@/lib/api";
import {
  formatDateTime,
  type Evidence,
  type NeedSignal,
  type ObjectiveStatus,
  type ProspectContact,
} from "@/lib/engine";
import { errorMessage } from "@/lib/query";

type Detail = {
  prospect: {
    id: string;
    name: string;
    website_url: string | null;
    primary_domain: string | null;
    address: string | null;
    phone: string | null;
    city: string | null;
    industry: string | null;
    size_estimate: string | null;
    status: string;
    source: string;
    profile: { summary?: string; needSignals?: NeedSignal[] };
  };
  evidence: Evidence[];
  contacts: ProspectContact[];
  objectives: Array<{ id: string; text: string; status: ObjectiveStatus }>;
  score: {
    score: number;
    components: { fit: number; need: number; reach: number; confidence: number };
    explanation: string[] | null;
    disqualified_reason: string | null;
    created_at: string;
  } | null;
  match: { service: string; fit_score: number; rationale: string; evidence_ids: string[] } | null;
  pitches: Array<{
    id: string;
    version: number;
    subject: string;
    body: string;
    status: string;
    service: string;
    contact_email: string | null;
    created_at: string;
  }>;
};

export default function ProspectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const detail = useQuery({
    queryKey: ["engine", "prospect", id],
    queryFn: () => apiFetch<Detail>(`/api/engine/prospects/${id}`),
  });

  return (
    <div>
      <div>
        <section className="min-w-0">
          <header className="px-4 pt-6 md:px-8 md:pt-8">
            <Link href="/engine/prospects" className="text-sm text-fg-muted hover:text-fg">
              ← All prospects
            </Link>
            <h1 className="mt-2 text-2xl font-semibold">
              {detail.data?.prospect.name ?? "Prospect"}
            </h1>
          </header>

          <div className="space-y-8 p-4 md:p-8">
            {detail.isPending ? (
              <p className="text-sm text-fg-muted">Loading…</p>
            ) : detail.isError ? (
              <p className="text-sm text-danger">
                {errorMessage(detail.error, "Unable to load this prospect.")}
              </p>
            ) : (
              <>
                <section className="rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)] p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1 text-sm text-fg-soft">
                      {detail.data.prospect.website_url && (
                        <a
                          href={detail.data.prospect.website_url}
                          target="_blank"
                          rel="noopener noreferrer nofollow"
                          className="text-info hover:underline"
                        >
                          {detail.data.prospect.primary_domain}
                        </a>
                      )}
                      <p>
                        {[
                          detail.data.prospect.industry,
                          detail.data.prospect.city,
                          detail.data.prospect.size_estimate,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                      {detail.data.prospect.address && (
                        <p className="text-fg-subtle">{detail.data.prospect.address}</p>
                      )}
                    </div>
                    <StatusBadge status={detail.data.prospect.status} />
                  </div>
                  <p className="mt-4 text-sm leading-6">
                    {detail.data.prospect.profile.summary ?? "Not researched yet."}
                  </p>
                </section>

                {(detail.data.score || detail.data.match) && (
                  <section className="grid gap-4 md:grid-cols-2">
                    {detail.data.score && (
                      <div className="rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)] p-5">
                        <div className="flex items-baseline justify-between">
                          <h2 className="font-semibold">Qualification</h2>
                          <span className="text-2xl font-semibold">{detail.data.score.score}</span>
                        </div>
                        <p className="mt-1 text-xs text-fg-subtle">
                          Fit {detail.data.score.components.fit} · Need{" "}
                          {detail.data.score.components.need} · Reach{" "}
                          {detail.data.score.components.reach} · Confidence{" "}
                          {detail.data.score.components.confidence}
                        </p>
                        <ul className="mt-3 space-y-1 text-sm text-fg-soft">
                          {(detail.data.score.explanation ?? []).map((line) => (
                            <li key={line}>{line.replace(/_/g, " ")}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {detail.data.match && (
                      <div className="rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)] p-5">
                        <h2 className="font-semibold">Best matching service</h2>
                        <p className="mt-2 text-lg">{detail.data.match.service}</p>
                        <p className="mt-2 text-sm text-fg-soft">{detail.data.match.rationale}</p>
                        <p className="mt-2 text-xs text-fg-subtle">
                          Fit {detail.data.match.fit_score}/100 ·{" "}
                          {detail.data.match.evidence_ids.map((id, index) => (
                            <a
                              key={id}
                              href={`#evidence-${id}`}
                              className="text-info hover:underline"
                            >
                              source {index + 1}{" "}
                            </a>
                          ))}
                        </p>
                      </div>
                    )}
                  </section>
                )}

                {detail.data.pitches.length > 0 && (
                  <section className="space-y-3">
                    <h2 className="font-semibold">Pitch drafts</h2>
                    {detail.data.pitches.map((pitch) => (
                      <article
                        key={pitch.id}
                        className="rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)] p-5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-fg-subtle">
                          <span>
                            v{pitch.version} · {pitch.service}
                            {pitch.contact_email ? ` · to ${pitch.contact_email}` : ""} ·{" "}
                            {formatDateTime(pitch.created_at)}
                          </span>
                          <StatusBadge status={pitch.status} />
                        </div>
                        <p className="mt-3 text-sm font-medium">{pitch.subject}</p>
                        <p className="mt-2 whitespace-pre-line text-sm leading-6 text-fg-soft">
                          {pitch.body}
                        </p>
                      </article>
                    ))}
                  </section>
                )}

                {(detail.data.prospect.profile.needSignals?.length ?? 0) > 0 && (
                  <section className="rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)] p-5">
                    <h2 className="font-semibold">Need signals</h2>
                    <ul className="mt-3 space-y-2 text-sm">
                      {detail.data.prospect.profile.needSignals!.map((signal) => (
                        <li key={`${signal.signal}-${signal.evidenceId}`}>
                          <span className="font-medium capitalize">
                            {signal.signal.replace(/_/g, " ")}
                          </span>
                          <span className="text-fg-soft"> — {signal.note} </span>
                          <a
                            href={`#evidence-${signal.evidenceId}`}
                            className="text-info hover:underline"
                          >
                            source
                          </a>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}

                <section className="rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)] p-5">
                  <h2 className="font-semibold">Business contacts</h2>
                  {detail.data.contacts.length === 0 ? (
                    <p className="mt-3 text-sm text-fg-muted">No contact points found yet.</p>
                  ) : (
                    <ul className="mt-3 space-y-2 text-sm">
                      {detail.data.contacts.map((contact) => (
                        <li key={contact.id} className="flex flex-wrap items-center gap-2">
                          <span>{contact.email ?? contact.phone}</span>
                          {contact.email_type && (
                            <span className="rounded bg-surface-2 px-2 py-0.5 text-xs text-fg-soft">
                              {contact.email_type}
                            </span>
                          )}
                          {contact.source_evidence_id && (
                            <a
                              href={`#evidence-${contact.source_evidence_id}`}
                              className="text-xs text-info hover:underline"
                            >
                              source
                            </a>
                          )}
                          <span className="text-xs text-fg-subtle">
                            kept until {formatDateTime(contact.retention_until)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                <section className="space-y-3">
                  <h2 className="font-semibold">Evidence</h2>
                  {detail.data.evidence.length === 0 ? (
                    <p className="text-sm text-fg-muted">
                      No pages fetched yet. Pages blocked by robots.txt are never fetched.
                    </p>
                  ) : (
                    detail.data.evidence.map((item) => (
                      <article
                        key={item.id}
                        id={`evidence-${item.id}`}
                        className="rounded-2xl border border-line bg-surface shadow-[var(--shadow-card)] p-5"
                      >
                        <a
                          href={item.source_url}
                          target="_blank"
                          rel="noopener noreferrer nofollow"
                          className="break-all text-sm text-info hover:underline"
                        >
                          {item.source_url}
                        </a>
                        <p className="mt-1 text-xs text-fg-subtle">
                          Fetched {formatDateTime(item.fetched_at)} · HTTP {item.http_status ?? "—"}
                          {item.extracted_fields.title ? ` · ${item.extracted_fields.title}` : ""}
                        </p>
                        {item.excerpt && (
                          <p className="mt-3 line-clamp-6 whitespace-pre-line text-sm text-fg-soft">
                            {item.excerpt}
                          </p>
                        )}
                      </article>
                    ))
                  )}
                </section>

                {detail.data.objectives.length > 0 && (
                  <section>
                    <h2 className="font-semibold">Found by</h2>
                    <ul className="mt-3 space-y-2 text-sm">
                      {detail.data.objectives.map((objective) => (
                        <li key={objective.id}>
                          <Link
                            href={`/engine/objectives/${objective.id}`}
                            className="text-info hover:underline"
                          >
                            {objective.text}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
              </>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
