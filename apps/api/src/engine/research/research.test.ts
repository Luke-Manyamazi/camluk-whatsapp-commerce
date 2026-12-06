import test from "node:test";
import assert from "node:assert/strict";
import { isPublicAddress } from "./address-policy.js";
import { GooglePlacesDiscovery } from "./discovery.js";
import { createGuardedLookup, ForbiddenAddressError } from "./fetcher.js";
import { extractPage } from "./html.js";
import { classifyEmail, normalizeCompanyName, normalizeDomain } from "./normalize.js";
import { parseRobots, policyForRobotsResponse } from "./robots.js";

test("company names normalise to one key regardless of legal suffixes and punctuation", () => {
  assert.equal(normalizeCompanyName("ABC Trading (Pvt) Ltd."), "abc trading");
  assert.equal(normalizeCompanyName("abc trading"), "abc trading");
  assert.equal(normalizeCompanyName("Smith & Sons Zimbabwe"), "smith and sons");
});

test("domains normalise and reject unusable values", () => {
  assert.equal(normalizeDomain("https://WWW.Example.co.zw/about?x=1"), "example.co.zw");
  assert.equal(normalizeDomain("example.co.zw"), "example.co.zw");
  assert.equal(normalizeDomain("ftp://example.com"), null);
  assert.equal(normalizeDomain("http://192.168.1.1"), null);
  assert.equal(normalizeDomain(""), null);
});

test("email classification prefers business contact points", () => {
  assert.equal(classifyEmail("info@example.co.zw"), "generic");
  assert.equal(classifyEmail("sales@example.co.zw"), "role");
  assert.equal(classifyEmail("tendai.moyo@example.co.zw"), "personal");
});

test("only public unicast addresses are allowed (SSRF guard)", () => {
  for (const address of ["8.8.8.8", "41.57.1.1", "2606:4700:4700::1111"]) {
    assert.equal(isPublicAddress(address), true, address);
  }
  for (const address of [
    "127.0.0.1",
    "10.0.0.5",
    "172.16.0.1",
    "172.31.255.255",
    "192.168.1.1",
    "169.254.169.254",
    "100.64.0.1",
    "0.0.0.0",
    "224.0.0.1",
    "::1",
    "::",
    "fd00::1",
    "fe80::1",
    "::ffff:127.0.0.1",
    "::ffff:10.0.0.1",
    "64:ff9b::a00:1",
    "not-an-ip",
  ]) {
    assert.equal(isPublicAddress(address), false, address);
  }
});

test("the connection-time lookup refuses hostnames that resolve to internal addresses", async () => {
  const lookup = createGuardedLookup(isPublicAddress);
  const error = await new Promise<Error | null>((resolve) =>
    lookup("localhost", { all: true }, (err) => resolve(err)),
  );
  assert.ok(error instanceof ForbiddenAddressError);
});

test("robots.txt: specific agent group, longest match, allow wins ties, wildcards and anchors", () => {
  const robots = parseRobots(
    [
      "User-agent: *",
      "Disallow: /",
      "",
      "User-agent: CamlukResearchBot",
      "Disallow: /private",
      "Allow: /private/public-page",
      "Disallow: /*.pdf$",
      "Crawl-delay: 10",
    ].join("\n"),
  );
  assert.equal(robots.isAllowed("/"), true);
  assert.equal(robots.isAllowed("/about"), true);
  assert.equal(robots.isAllowed("/private/data"), false);
  assert.equal(robots.isAllowed("/private/public-page"), true);
  assert.equal(robots.isAllowed("/files/report.pdf"), false);
  assert.equal(robots.isAllowed("/files/report.pdf?x=1"), true);
  assert.equal(robots.crawlDelayMs, 10_000);

  const generic = parseRobots("User-agent: *\nDisallow: /admin\nDisallow:");
  assert.equal(generic.isAllowed("/admin/x"), false);
  assert.equal(generic.isAllowed("/shop"), true);
});

test("robots.txt fetch outcomes: missing allows, unreachable or erroring disallows", () => {
  assert.equal(policyForRobotsResponse(404, null).isAllowed("/x"), true);
  assert.equal(policyForRobotsResponse(500, null).isAllowed("/x"), false);
  assert.equal(policyForRobotsResponse(null, null).isAllowed("/x"), false);
  assert.equal(policyForRobotsResponse(200, "User-agent: *\nDisallow: /x").isAllowed("/x"), false);
});

test("HTML extraction returns text, contacts and relevant same-site links only", () => {
  const html = `<!doctype html><html><head><title>Acme &amp; Co | Harare</title>
    <meta name="description" content="Hardware supplier in Harare">
    <script>var secret = "ignore me";</script><style>.x{}</style></head>
    <body><nav><a href="/contact-us">Contact</a><a href="https://other.example/about">Elsewhere</a>
    <a href="mailto:Sales@Acme.co.zw?subject=hi">Email</a></nav>
    <p>We take orders on WhatsApp: +263 77 123 4567.</p><p>Write to info@acme.co.zw</p>
    <img src="logo@2x.png"></body></html>`;
  const page = extractPage(html, "https://www.acme.co.zw/");
  assert.equal(page.title, "Acme & Co | Harare");
  assert.equal(page.description, "Hardware supplier in Harare");
  assert.ok(page.text.includes("We take orders on WhatsApp"));
  assert.ok(!page.text.includes("ignore me"));
  assert.deepEqual(page.emails.sort(), ["info@acme.co.zw", "sales@acme.co.zw"]);
  assert.deepEqual(page.phones, ["+263771234567"]);
  assert.deepEqual(page.relevantLinks, ["https://www.acme.co.zw/contact-us"]);
});

test("Google Places discovery sends a Zimbabwe-scoped, field-masked request and maps results", async () => {
  let captured: { url: string; init: { headers: Record<string, string>; body: string } } | null =
    null;
  const discovery = new GooglePlacesDiscovery("test-key", async (url, init) => {
    captured = { url, init };
    return {
      ok: true,
      status: 200,
      text: async () => "",
      json: async () => ({
        places: [
          {
            id: "p1",
            displayName: { text: "Harare Hardware" },
            websiteUri: "https://www.harare-hardware.co.zw/",
            formattedAddress: "1 Samora Machel Ave, Harare",
            internationalPhoneNumber: "+263 24 270 0000",
            primaryTypeDisplayName: { text: "Hardware store" },
            businessStatus: "OPERATIONAL",
          },
          { id: "p2", displayName: { text: "Closed Shop" }, businessStatus: "CLOSED_PERMANENTLY" },
          { id: "p3" },
        ],
      }),
    };
  });
  const results = await discovery.search({ query: "hardware stores in Harare", maxResults: 50 });
  assert.equal(captured!.url, "https://places.googleapis.com/v1/places:searchText");
  assert.equal(captured!.init.headers["x-goog-api-key"], "test-key");
  assert.match(captured!.init.headers["x-goog-fieldmask"], /places\.websiteUri/);
  assert.deepEqual(JSON.parse(captured!.init.body), {
    textQuery: "hardware stores in Harare",
    regionCode: "ZW",
    maxResultCount: 20,
  });
  assert.deepEqual(results, [
    {
      name: "Harare Hardware",
      websiteUrl: "https://www.harare-hardware.co.zw/",
      domain: "harare-hardware.co.zw",
      address: "1 Samora Machel Ave, Harare",
      phone: "+263 24 270 0000",
      category: "Hardware store",
      source: "google_places",
      sourceRef: "p1",
    },
  ]);
});
