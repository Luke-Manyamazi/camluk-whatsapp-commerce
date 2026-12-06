import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import type pg from "pg";
import { SafeFetcher } from "../../src/engine/research/fetcher.js";
import { createMigratedDatabase, dropDatabase, poolFor } from "./harness.js";

// The fetcher against a real HTTP server and database. The test server lives on
// 127.0.0.1, which production refuses; the test fetcher widens the address and port
// policy for that one address, and a separate test proves the production defaults
// refuse it.

const DB = "camluk_fetcher_test";
const BUSINESS = "cccccccc-0000-4000-8000-000000000001";
let admin: pg.Client;
let pool: pg.Pool;
let server: http.Server;
let origin: string;
const hits: Record<string, number> = {};

before(async () => {
  admin = await createMigratedDatabase(DB);
  pool = poolFor(DB);
  await admin.query(`insert into public.businesses (id, name, slug) values ($1, 'F', 'fetcher')`, [
    BUSINESS,
  ]);
  server = http.createServer((req, res) => {
    const path = req.url ?? "/";
    hits[path] = (hits[path] ?? 0) + 1;
    const send = (
      status: number,
      type: string,
      body: string | Buffer,
      headers: Record<string, string> = {},
    ) => {
      res.writeHead(status, { "content-type": type, ...headers });
      res.end(body);
    };
    if (path === "/robots.txt")
      return send(200, "text/plain", "User-agent: *\nDisallow: /private\n");
    if (path === "/page")
      return send(
        200,
        "text/html; charset=utf-8",
        "<html><title>Acme</title><p>Hello Harare</p></html>",
      );
    if (path === "/private") return send(200, "text/html", "secret");
    if (path === "/to-page") return send(302, "text/plain", "", { location: "/page" });
    if (path === "/to-private") return send(302, "text/plain", "", { location: "/private" });
    if (path === "/to-metadata")
      return send(302, "text/plain", "", { location: "http://169.254.169.254/latest/meta-data" });
    if (path === "/loop") return send(302, "text/plain", "", { location: "/loop" });
    if (path === "/big") return send(200, "text/html", Buffer.alloc(5000, "a"));
    if (path === "/image") return send(200, "image/png", Buffer.from([1, 2, 3]));
    if (path === "/user-agent") return send(200, "text/plain", String(req.headers["user-agent"]));
    return send(404, "text/plain", "not found");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(async () => {
  await new Promise<void>((resolve) => server?.close(() => resolve()));
  await pool?.end();
  if (admin) await dropDatabase(admin, DB);
});

function testFetcher(overrides: Partial<ConstructorParameters<typeof SafeFetcher>[0]> = {}) {
  const port = new URL(origin).port;
  return new SafeFetcher({
    db: pool,
    minDelayMs: 0,
    maxBytes: 1000,
    isAllowedAddress: (address) => address === "127.0.0.1",
    allowedPorts: new Set([port]),
    ...overrides,
  });
}

describe("safe fetching", () => {
  test("fetches an allowed page with an identifying user agent and a content hash", async () => {
    const fetcher = testFetcher();
    const result = await fetcher.fetchPage(BUSINESS, `${origin}/page`);
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.match(result.body, /Hello Harare/);
      assert.match(result.contentHash, /^[0-9a-f]{64}$/);
    }
    const ua = await fetcher.fetchPage(BUSINESS, `${origin}/user-agent`);
    assert.ok(ua.ok && ua.body.startsWith("CamlukResearchBot/1.0"));
    await fetcher.close();
  });

  test("respects robots.txt, including after a redirect, and caches robots.txt", async () => {
    const fetcher = testFetcher();
    assert.deepEqual(await fetcher.fetchPage(BUSINESS, `${origin}/private`), {
      ok: false,
      reason: "robots_disallowed",
      finalUrl: `${origin}/private`,
    });
    const redirected = await fetcher.fetchPage(BUSINESS, `${origin}/to-private`);
    assert.equal(redirected.ok ? "ok" : redirected.reason, "robots_disallowed");
    assert.equal(hits["/private"] ?? 0, 0, "a disallowed page must never be requested");
    assert.equal(hits["/robots.txt"], 1, "robots.txt is fetched once and cached");
    await fetcher.close();
  });

  test("follows safe redirects but refuses one that points at an internal address", async () => {
    const fetcher = testFetcher();
    const followed = await fetcher.fetchPage(BUSINESS, `${origin}/to-page`);
    assert.ok(followed.ok && followed.finalUrl === `${origin}/page`);
    const metadata = await fetcher.fetchPage(BUSINESS, `${origin}/to-metadata`);
    assert.equal(metadata.ok ? "ok" : metadata.reason, "forbidden_address");
    const loop = await fetcher.fetchPage(BUSINESS, `${origin}/loop`);
    assert.equal(loop.ok ? "ok" : loop.reason, "too_many_redirects");
    await fetcher.close();
  });

  test("rejects oversized and non-text responses and reports HTTP errors", async () => {
    const fetcher = testFetcher();
    const big = await fetcher.fetchPage(BUSINESS, `${origin}/big`);
    assert.equal(big.ok ? "ok" : big.reason, "too_large");
    const image = await fetcher.fetchPage(BUSINESS, `${origin}/image`);
    assert.equal(image.ok ? "ok" : image.reason, "unsupported_content");
    const missing = await fetcher.fetchPage(BUSINESS, `${origin}/missing`);
    assert.deepEqual(missing.ok ? "ok" : [missing.reason, missing.status], ["http_error", 404]);
    await fetcher.close();
  });

  test("a business's blocked domains are never fetched", async () => {
    await pool.query(
      `insert into public.crawl_blocked_domains (business_id, domain, reason) values ($1, '127.0.0.1', 'test')`,
      [BUSINESS],
    );
    const fetcher = testFetcher();
    const before = hits["/page"] ?? 0;
    const result = await fetcher.fetchPage(BUSINESS, `${origin}/page`);
    assert.equal(result.ok ? "ok" : result.reason, "blocked_domain");
    assert.equal(hits["/page"] ?? 0, before);
    await pool.query(`delete from public.crawl_blocked_domains where business_id = $1`, [BUSINESS]);
    await fetcher.close();
  });

  test("requests to one host are spaced out across fetcher instances", async () => {
    const waits: number[] = [];
    const sleep = async (ms: number) => {
      waits.push(ms);
    };
    const one = testFetcher({ minDelayMs: 2000, sleep });
    const two = testFetcher({ minDelayMs: 2000, sleep });
    await one.fetchPage(BUSINESS, `${origin}/page`);
    await two.fetchPage(BUSINESS, `${origin}/page`);
    assert.equal(waits.length, 1, "the second request must wait for its slot");
    assert.ok(waits[0] > 1000 && waits[0] <= 2000, `waited ${waits[0]}ms`);
    const impatient = testFetcher({ minDelayMs: 60_000, maxWaitMs: 1000, sleep });
    await impatient.fetchPage(BUSINESS, `${origin}/page`);
    const limited = await impatient.fetchPage(BUSINESS, `${origin}/page`);
    assert.equal(limited.ok ? "ok" : limited.reason, "rate_limited");
    await Promise.all([one.close(), two.close(), impatient.close()]);
  });
});

test("production defaults refuse internal addresses, odd ports, credentials and other schemes", async () => {
  const fetcher = new SafeFetcher({ db: pool });
  const reasons: Record<string, string> = {};
  for (const url of [
    "http://127.0.0.1/",
    "http://[::1]/",
    "http://169.254.169.254/latest/meta-data",
    "http://10.0.0.8/",
    `${origin}/page`,
    "http://user:pass@example.com/",
    "http://example.com:8080/",
    "file:///etc/passwd",
    "javascript:alert(1)",
  ]) {
    const result = await fetcher.fetchPage(BUSINESS, url);
    reasons[url] = result.ok ? "ok" : result.reason;
  }
  assert.deepEqual(reasons, {
    "http://127.0.0.1/": "forbidden_address",
    "http://[::1]/": "forbidden_address",
    "http://169.254.169.254/latest/meta-data": "forbidden_address",
    "http://10.0.0.8/": "forbidden_address",
    [`${origin}/page`]: "forbidden_address",
    "http://user:pass@example.com/": "invalid_url",
    "http://example.com:8080/": "invalid_url",
    "file:///etc/passwd": "invalid_url",
    "javascript:alert(1)": "invalid_url",
  });
  await fetcher.close();
});
