import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ClaudeWebDiscovery,
  isDirectoryDomain,
  type MessagesClient,
} from "./claude-web-discovery.js";
import { createDiscoveryProvider } from "./discovery.js";

function scripted(responses: Array<{ content: any[]; stop_reason: string }>) {
  const requests: Array<Record<string, any>> = [];
  const client: MessagesClient = {
    async create(body) {
      requests.push(structuredClone(body));
      return responses[Math.min(requests.length - 1, responses.length - 1)];
    },
  };
  return { client, requests };
}

const searchResults = (urls: string[]) => ({
  type: "web_search_tool_result",
  tool_use_id: "srvtoolu_1",
  content: urls.map((url) => ({ type: "web_search_result", url, title: url })),
});

const report = (businesses: unknown[]) => ({
  type: "tool_use",
  id: "toolu_1",
  name: "report_businesses",
  input: { businesses },
});

test("keeps only businesses whose own site the search surfaced", async () => {
  const { client, requests } = scripted([
    {
      stop_reason: "tool_use",
      content: [
        { type: "server_tool_use", id: "srvtoolu_1", name: "web_search", input: { query: "q" } },
        searchResults([
          "https://www.swiftfreight.co.za/about",
          "https://www.yellowpages.co.za/logistics",
          "https://directory.example.org/list",
        ]),
        report([
          { name: "Swift Freight", websiteUrl: "https://www.swiftfreight.co.za", city: "Durban" },
          // Also in the results, but a directory, not a business site.
          { name: "Yellow Pages", websiteUrl: "https://www.yellowpages.co.za" },
          // Never surfaced by the search: the model only "remembers" it.
          { name: "Imagined Logistics", websiteUrl: "https://imagined-logistics.co.za" },
          // Found through a listing page the search did return.
          {
            name: "Cape Couriers",
            websiteUrl: "capecouriers.co.za",
            sourceUrl: "https://directory.example.org/list",
          },
          // Duplicate domain.
          { name: "Swift Freight (Pty) Ltd", websiteUrl: "https://swiftfreight.co.za/contact" },
        ]),
      ],
    },
  ]);
  const found = await new ClaudeWebDiscovery({ client }).search({
    query: "logistics companies in South Africa",
    regionCode: "ZA",
  });
  assert.deepEqual(
    found.map((b) => [b.name, b.websiteUrl, b.source]),
    [
      ["Swift Freight", "https://swiftfreight.co.za/", "web"],
      ["Cape Couriers", "https://capecouriers.co.za/", "web"],
    ],
  );
  const tools = requests[0].tools as Array<Record<string, any>>;
  assert.equal(tools[0].type, "web_search_20250305");
  assert.equal(tools[0].max_uses, 3);
  assert.deepEqual(tools[0].user_location, { type: "approximate", country: "ZA" });
  assert.equal(requests[0].model, "claude-haiku-5-5");
});

test("continues a paused turn by sending it back unchanged", async () => {
  const paused = [
    { type: "server_tool_use", id: "srvtoolu_1", name: "web_search", input: { query: "q" } },
    searchResults(["https://acme.co.zw/"]),
  ];
  const { client, requests } = scripted([
    { stop_reason: "pause_turn", content: paused },
    {
      stop_reason: "tool_use",
      content: [report([{ name: "Acme", websiteUrl: "https://acme.co.zw" }])],
    },
  ]);
  const found = await new ClaudeWebDiscovery({ client }).search({ query: "hardware in Harare" });
  assert.equal(found.length, 1);
  assert.equal(requests.length, 2);
  assert.deepEqual(requests[1].messages.at(-1), { role: "assistant", content: paused });
});

test("a search error surfaces; a report that never comes yields no businesses", async () => {
  const failing = scripted([
    {
      stop_reason: "end_turn",
      content: [
        {
          type: "web_search_tool_result",
          tool_use_id: "srvtoolu_1",
          content: { type: "web_search_tool_result_error", error_code: "unavailable" },
        },
      ],
    },
  ]);
  await assert.rejects(
    new ClaudeWebDiscovery({ client: failing.client }).search({ query: "x y z" }),
    /Claude web search failed: unavailable/,
  );
  const silent = scripted([
    { stop_reason: "end_turn", content: [{ type: "text", text: "Sorry" }] },
  ]);
  assert.deepEqual(
    await new ClaudeWebDiscovery({ client: silent.client }).search({ query: "abc" }),
    [],
  );
});

test("directory, social and news sites are not business websites", () => {
  for (const domain of [
    "facebook.com",
    "m.facebook.com",
    "yellowpages.co.za",
    "news24.com",
    "cylex.co.za",
  ]) {
    assert.ok(isDirectoryDomain(domain), domain);
  }
  for (const domain of ["solxtech.co.za", "swiftfreight.co.za", "camluk.co.za"]) {
    assert.ok(!isDirectoryDomain(domain), domain);
  }
});

test("provider selection: Places, then Claude web search, then a clear error", async () => {
  assert.equal(
    createDiscoveryProvider({ GOOGLE_PLACES_API_KEY: "g", ANTHROPIC_API_KEY: "a" }).name,
    "google_places",
  );
  assert.equal(createDiscoveryProvider({ ANTHROPIC_API_KEY: "a" }).name, "claude_web_search");
  assert.equal(
    createDiscoveryProvider({ GOOGLE_PLACES_API_KEY: " ", ANTHROPIC_API_KEY: "a" }).name,
    "claude_web_search",
  );
  assert.equal(
    createDiscoveryProvider({
      GOOGLE_PLACES_API_KEY: "g",
      ANTHROPIC_API_KEY: "a",
      DISCOVERY_PROVIDER: "claude_web_search",
    }).name,
    "claude_web_search",
  );
  const none = createDiscoveryProvider({});
  await assert.rejects(none.search({ query: "abc" }), /set ANTHROPIC_API_KEY/);
});

test("retries without a location when web search doesn't support the country", async () => {
  const requests: Array<Record<string, any>> = [];
  const client = {
    async create(body: Record<string, unknown>) {
      requests.push(structuredClone(body));
      const tools = body.tools as Array<Record<string, any>>;
      if (tools[0].user_location)
        throw new Error(
          "400 tools.0.web_search_20250305: Country code ZW is not supported. (type: invalid_request_error)",
        );
      return {
        stop_reason: "tool_use",
        content: [
          searchResults(["https://www.masvingohardware.co.zw/"]),
          report([{ name: "Masvingo Hardware", websiteUrl: "https://masvingohardware.co.zw" }]),
        ],
      };
    },
  };
  const found = await new ClaudeWebDiscovery({ client }).search({
    query: "hardware stores in Masvingo",
    regionCode: "ZW",
  });
  assert.deepEqual(
    found.map((b) => b.name),
    ["Masvingo Hardware"],
  );
  assert.equal(requests.length, 2);
  assert.equal((requests[1].tools as Array<Record<string, any>>)[0].user_location, undefined);
  assert.match(String(requests[1].messages[0].content), /Zimbabwe/);
});

test("other errors are not retried", async () => {
  let calls = 0;
  const client = {
    async create() {
      calls++;
      throw new Error("529 overloaded");
    },
  };
  await assert.rejects(
    new ClaudeWebDiscovery({ client }).search({ query: "x", regionCode: "ZW" }),
    /overloaded/,
  );
  assert.equal(calls, 1);
});
