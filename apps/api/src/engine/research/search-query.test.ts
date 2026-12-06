import { test } from "node:test";
import assert from "node:assert/strict";
import { businessSearchFromObjective } from "./search-query.js";

test("the reported objective becomes a South African directory search", () => {
  assert.deepEqual(
    businessSearchFromObjective(
      "Find a business in South Arica that may need Camluk's AI Automations services",
    ),
    { query: "logistics companies in South Africa", regionCode: "ZA" },
  );
});

test("a named industry and city are used as they are", () => {
  assert.deepEqual(
    businessSearchFromObjective("Find 5 private schools in Cape Town that take enquiries by phone"),
    { query: "private schools in Cape Town", regionCode: "ZA" },
  );
  assert.deepEqual(
    businessSearchFromObjective(
      "Find logistics companies in Harare that could use WhatsApp ordering",
    ),
    { query: "logistics companies in Harare", regionCode: "ZW" },
  );
});

test("with no place, the search defaults to Harare, Zimbabwe", () => {
  assert.deepEqual(
    businessSearchFromObjective("Find pharmacies that could use WhatsApp ordering"),
    {
      query: "pharmacies in Harare",
      regionCode: "ZW",
    },
  );
});

test("with no industry, the service mentioned picks a likely segment", () => {
  assert.equal(
    businessSearchFromObjective("Find businesses in Bulawayo for WhatsApp commerce").query,
    "retail shops in Bulawayo",
  );
});
