import crypto from "node:crypto";
import dns from "node:dns";
import net from "node:net";
import { Agent, fetch, type Dispatcher } from "undici";
import type { Queryable } from "../db.js";
import { isPublicAddress } from "./address-policy.js";
import { policyForRobotsResponse, type RobotsPolicy } from "./robots.js";

export const DEFAULT_USER_AGENT =
  "EzGroResearchBot/1.0 (EzGro BusinessOS by Camluk Technologies; +https://camluk.co.za; respects robots.txt)";

export type FetchFailure =
  | "invalid_url"
  | "blocked_domain"
  | "robots_disallowed"
  | "forbidden_address"
  | "rate_limited"
  | "too_large"
  | "unsupported_content"
  | "http_error"
  | "too_many_redirects"
  | "network_error";

export type FetchOutcome =
  | {
      ok: true;
      requestedUrl: string;
      finalUrl: string;
      status: number;
      contentType: string;
      body: string;
      contentHash: string;
      robotsAllowed: true;
    }
  | { ok: false; reason: FetchFailure; status?: number; detail?: string; finalUrl?: string };

export interface SafeFetcherOptions {
  db: Queryable;
  userAgent?: string;
  /** Minimum gap between requests to one host, across all workers. */
  minDelayMs?: number;
  /** Give up instead of waiting longer than this for a host's next slot. */
  maxWaitMs?: number;
  timeoutMs?: number;
  maxBytes?: number;
  maxRedirects?: number;
  robotsTtlMs?: number;
  /** Address check applied at connection time. Tests may widen it; production never does. */
  isAllowedAddress?: (address: string) => boolean;
  /** Ports that may be fetched. Production: 80 and 443 only. */
  allowedPorts?: Set<string>;
  /** Hostname resolution (system DNS by default). The address check applies either way. */
  resolveHost?: HostResolver;
  sleep?: (ms: number) => Promise<void>;
}

const DEFAULT_PORTS = new Set(["", "80", "443"]);

export class ForbiddenAddressError extends Error {
  constructor(readonly address: string) {
    super(`Refusing to connect to non-public address ${address}`);
  }
}

type LookupCallback = (
  error: Error | null,
  address: string | Array<{ address: string; family: number }>,
  family?: number,
) => void;

/**
 * DNS lookup for outbound sockets that fails unless every resolved address is allowed.
 * Used at connection time, which also covers DNS rebinding between check and connect.
 */
export type HostResolver = (
  hostname: string,
  callback: (error: Error | null, addresses: Array<{ address: string; family: number }>) => void,
) => void;

const systemResolver: HostResolver = (hostname, callback) =>
  dns.lookup(hostname, { all: true, family: 0 }, (error, addresses) =>
    callback(error, addresses ?? []),
  );

export function createGuardedLookup(
  allowed: (address: string) => boolean,
  resolve: HostResolver = systemResolver,
) {
  return (hostname: string, options: { all?: boolean }, callback: LookupCallback) => {
    resolve(hostname, (error, addresses) => {
      if (error) return callback(error, "", 0);
      const forbidden = addresses.find((entry) => !allowed(entry.address));
      if (forbidden || addresses.length === 0) {
        return callback(new ForbiddenAddressError(forbidden?.address ?? hostname), "", 0);
      }
      if (options?.all) return callback(null, addresses);
      callback(null, addresses[0].address, addresses[0].family);
    });
  };
}

/**
 * Fetches public web pages politely and safely (docs/ai-engine/05 §5.7). One instance
 * can be shared; all state that must be shared between workers lives in Postgres.
 */
export class SafeFetcher {
  private readonly options: Required<Omit<SafeFetcherOptions, "db">> & { db: Queryable };
  private readonly dispatcher: Dispatcher;

  constructor(options: SafeFetcherOptions) {
    this.options = {
      userAgent: DEFAULT_USER_AGENT,
      minDelayMs: 5000,
      maxWaitMs: 30_000,
      timeoutMs: 15_000,
      maxBytes: 2_000_000,
      maxRedirects: 3,
      robotsTtlMs: 24 * 60 * 60 * 1000,
      isAllowedAddress: isPublicAddress,
      allowedPorts: DEFAULT_PORTS,
      resolveHost: systemResolver,
      sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      ...options,
    };
    // Every address a hostname resolves to is checked when the socket connects, so a
    // name that resolves to an internal address (or rebinds to one) is refused.
    this.dispatcher = new Agent({
      connect: {
        lookup: createGuardedLookup(this.options.isAllowedAddress, this.options.resolveHost),
      },
    });
  }

  async close(): Promise<void> {
    await this.dispatcher.close();
  }

  /** Validates a URL before any network activity. */
  private checkUrl(raw: string): URL | FetchFailure {
    let url: URL;
    try {
      url = new URL(raw);
    } catch {
      return "invalid_url";
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") return "invalid_url";
    // Internal addresses are reported as such before other checks, for a clear audit trail.
    const host = url.hostname.replace(/^\[|\]$/g, "");
    if (net.isIP(host) && !this.options.isAllowedAddress(host)) return "forbidden_address";
    if (url.username || url.password || !this.options.allowedPorts.has(url.port)) {
      return "invalid_url";
    }
    if (!net.isIP(host) && !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(host)) return "invalid_url";
    url.hash = "";
    return url;
  }

  private async isBlocked(businessId: string, host: string): Promise<boolean> {
    const labels = host
      .toLowerCase()
      .replace(/^www\./, "")
      .split(".");
    const candidates = labels.slice(0, -1).map((_, index) => labels.slice(index).join("."));
    const { rowCount } = await this.options.db.query(
      `select 1 from public.crawl_blocked_domains where business_id = $1 and domain = any($2) limit 1`,
      [businessId, candidates],
    );
    return Boolean(rowCount);
  }

  /** Low-level GET with the connection guard, a timeout and a size cap. No redirects. */
  private async request(
    url: URL,
    maxBytes: number,
  ): Promise<
    | {
        kind: "response";
        status: number;
        contentType: string;
        location: string | null;
        body: string;
      }
    | { kind: "error"; reason: FetchFailure; detail: string }
  > {
    try {
      const response = await fetch(url, {
        dispatcher: this.dispatcher,
        redirect: "manual",
        signal: AbortSignal.timeout(this.options.timeoutMs),
        headers: {
          "user-agent": this.options.userAgent,
          accept: "text/html,text/plain;q=0.9,*/*;q=0.1",
        },
      });
      const contentType = response.headers.get("content-type") ?? "";
      const location = response.headers.get("location");
      const declared = Number(response.headers.get("content-length") ?? "0");
      if (declared > maxBytes) {
        await response.body?.cancel();
        return { kind: "error", reason: "too_large", detail: `${declared} bytes` };
      }
      const chunks: Uint8Array[] = [];
      let total = 0;
      if (response.body) {
        for await (const chunk of response.body) {
          total += chunk.byteLength;
          if (total > maxBytes)
            return { kind: "error", reason: "too_large", detail: `>${maxBytes} bytes` };
          chunks.push(chunk);
        }
      }
      const body = new TextDecoder("utf-8", { fatal: false }).decode(Buffer.concat(chunks));
      return { kind: "response", status: response.status, contentType, location, body };
    } catch (error) {
      const cause = (error as { cause?: unknown }).cause;
      if (cause instanceof ForbiddenAddressError || error instanceof ForbiddenAddressError) {
        return {
          kind: "error",
          reason: "forbidden_address",
          detail: (cause as Error)?.message ?? "",
        };
      }
      return { kind: "error", reason: "network_error", detail: (error as Error).message };
    }
  }

  /** robots.txt for a host, cached in crawl_domains and shared by all workers. */
  async robotsFor(url: URL): Promise<RobotsPolicy> {
    const host = url.hostname.toLowerCase();
    const cached = await this.options.db.query<{
      robots_txt: string | null;
      robots_status: number | null;
      fresh: boolean;
    }>(
      `select robots_txt, robots_status, robots_fetched_at > now() - make_interval(secs => $2 / 1000.0) as fresh
         from public.crawl_domains where domain = $1`,
      [host, this.options.robotsTtlMs],
    );
    if (cached.rows[0]?.fresh) {
      return policyForRobotsResponse(cached.rows[0].robots_status, cached.rows[0].robots_txt);
    }

    let target = new URL("/robots.txt", url.origin);
    let status: number | null = null;
    let body: string | null = null;
    for (let hop = 0; hop <= this.options.maxRedirects; hop += 1) {
      const result = await this.request(target, 500_000);
      if (result.kind === "error") break;
      if (result.status >= 300 && result.status < 400 && result.location) {
        const next = this.checkUrl(new URL(result.location, target).toString());
        if (typeof next === "string") break;
        target = next;
        continue;
      }
      status = result.status;
      body = result.status >= 200 && result.status < 300 ? result.body : null;
      break;
    }
    await this.options.db.query(
      `insert into public.crawl_domains (domain, robots_txt, robots_status, robots_fetched_at)
       values ($1, $2, $3, now())
       on conflict (domain) do update
         set robots_txt = excluded.robots_txt, robots_status = excluded.robots_status,
             robots_fetched_at = now(), updated_at = now()`,
      [host, body?.slice(0, 200_000) ?? null, status],
    );
    return policyForRobotsResponse(status, body);
  }

  /** Fetches one page for a business, applying every rule above to each redirect hop. */
  async fetchPage(businessId: string, rawUrl: string): Promise<FetchOutcome> {
    const first = this.checkUrl(rawUrl);
    if (typeof first === "string") return { ok: false, reason: first };
    let url = first;

    for (let hop = 0; hop <= this.options.maxRedirects; hop += 1) {
      if (await this.isBlocked(businessId, url.hostname)) {
        return { ok: false, reason: "blocked_domain", finalUrl: url.toString() };
      }
      const robots = await this.robotsFor(url);
      if (!robots.isAllowed(`${url.pathname}${url.search}`)) {
        return { ok: false, reason: "robots_disallowed", finalUrl: url.toString() };
      }
      const delay = Math.max(this.options.minDelayMs, robots.crawlDelayMs ?? 0);
      const { rows } = await this.options.db.query<{ wait: number }>(
        "select public.reserve_crawl_slot($1, $2) as wait",
        [url.hostname.toLowerCase(), delay],
      );
      if (rows[0].wait > this.options.maxWaitMs) {
        return { ok: false, reason: "rate_limited", detail: `next slot in ${rows[0].wait}ms` };
      }
      if (rows[0].wait > 0) await this.options.sleep(rows[0].wait);

      const result = await this.request(url, this.options.maxBytes);
      if (result.kind === "error") {
        return {
          ok: false,
          reason: result.reason,
          detail: result.detail,
          finalUrl: url.toString(),
        };
      }
      if (result.status >= 300 && result.status < 400) {
        if (!result.location) return { ok: false, reason: "http_error", status: result.status };
        const next = this.checkUrl(new URL(result.location, url).toString());
        if (typeof next === "string") return { ok: false, reason: next, finalUrl: result.location };
        url = next;
        continue;
      }
      if (result.status >= 400) {
        return { ok: false, reason: "http_error", status: result.status, finalUrl: url.toString() };
      }
      const type = result.contentType.toLowerCase();
      if (
        !type.startsWith("text/html") &&
        !type.startsWith("text/plain") &&
        !type.startsWith("application/xhtml")
      ) {
        return { ok: false, reason: "unsupported_content", detail: type, finalUrl: url.toString() };
      }
      return {
        ok: true,
        requestedUrl: rawUrl,
        finalUrl: url.toString(),
        status: result.status,
        contentType: result.contentType,
        body: result.body,
        contentHash: crypto.createHash("sha256").update(result.body).digest("hex"),
        robotsAllowed: true,
      };
    }
    return { ok: false, reason: "too_many_redirects", finalUrl: url.toString() };
  }
}
