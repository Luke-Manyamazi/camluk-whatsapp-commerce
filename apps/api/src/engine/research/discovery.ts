import Anthropic from "@anthropic-ai/sdk";
import { ClaudeWebDiscovery, type MessagesClient } from "./claude-web-discovery.js";
import { normalizeDomain } from "./normalize.js";

/** A business found by a discovery source, before deduplication. */
export interface DiscoveredBusiness {
  name: string;
  websiteUrl: string | null;
  domain: string | null;
  address: string | null;
  phone: string | null;
  category: string | null;
  source: "google_places" | "web";
  sourceRef: string;
}

export interface DiscoveryQuery {
  query: string;
  regionCode?: string;
  maxResults?: number;
}

export interface DiscoveryProvider {
  readonly name: string;
  search(query: DiscoveryQuery): Promise<DiscoveredBusiness[]>;
}

export class DiscoveryNotConfiguredError extends Error {
  constructor() {
    super(
      "Business discovery is not configured: set ANTHROPIC_API_KEY (Claude web search) or GOOGLE_PLACES_API_KEY on the API service.",
    );
  }
}

type FetchLike = (
  url: string,
  init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal },
) => Promise<{
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
  text(): Promise<string>;
}>;

interface PlacesResponse {
  places?: Array<{
    id?: string;
    displayName?: { text?: string };
    websiteUri?: string;
    formattedAddress?: string;
    nationalPhoneNumber?: string;
    internationalPhoneNumber?: string;
    primaryTypeDisplayName?: { text?: string };
    primaryType?: string;
    businessStatus?: string;
  }>;
}

/**
 * Google Places API (New) Text Search — the accepted discovery source (decision D2).
 * Only business listing fields are requested; closed businesses are skipped.
 */
export class GooglePlacesDiscovery implements DiscoveryProvider {
  readonly name = "google_places";
  private static readonly FIELDS = [
    "places.id",
    "places.displayName",
    "places.websiteUri",
    "places.formattedAddress",
    "places.nationalPhoneNumber",
    "places.internationalPhoneNumber",
    "places.primaryType",
    "places.primaryTypeDisplayName",
    "places.businessStatus",
  ].join(",");

  constructor(
    private readonly apiKey: string,
    private readonly fetchImpl: FetchLike = globalThis.fetch as unknown as FetchLike,
  ) {}

  async search(query: DiscoveryQuery): Promise<DiscoveredBusiness[]> {
    const response = await this.fetchImpl("https://places.googleapis.com/v1/places:searchText", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-goog-api-key": this.apiKey,
        "x-goog-fieldmask": GooglePlacesDiscovery.FIELDS,
      },
      body: JSON.stringify({
        textQuery: query.query,
        regionCode: query.regionCode ?? "ZW",
        maxResultCount: Math.min(Math.max(query.maxResults ?? 10, 1), 20),
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 300);
      throw new Error(`Google Places search failed (${response.status}): ${detail}`);
    }
    const data = (await response.json()) as PlacesResponse;
    return (data.places ?? [])
      .filter((place) => place.id && place.displayName?.text)
      .filter((place) => !place.businessStatus || place.businessStatus === "OPERATIONAL")
      .map((place) => ({
        name: place.displayName!.text!.slice(0, 200),
        websiteUrl: place.websiteUri ?? null,
        domain: normalizeDomain(place.websiteUri),
        address: place.formattedAddress ?? null,
        phone: place.internationalPhoneNumber ?? place.nationalPhoneNumber ?? null,
        category: place.primaryTypeDisplayName?.text ?? place.primaryType ?? null,
        source: "google_places" as const,
        sourceRef: place.id!,
      }));
  }
}

/**
 * Discovery from configuration. DISCOVERY_PROVIDER picks one explicitly
 * ("google_places" or "claude_web_search"); otherwise Google Places is used when its key
 * is set, then Claude web search when an Anthropic key is set.
 */
export function createDiscoveryProvider(env = process.env): DiscoveryProvider {
  const placesKey = env.GOOGLE_PLACES_API_KEY?.trim();
  const anthropicKey = env.ANTHROPIC_API_KEY?.trim();
  const choice = env.DISCOVERY_PROVIDER?.trim();

  if ((choice === "google_places" || !choice) && placesKey) {
    return new GooglePlacesDiscovery(placesKey);
  }
  if ((choice === "claude_web_search" || !choice) && anthropicKey) {
    const client = new Anthropic({ apiKey: anthropicKey, maxRetries: 2 });
    return new ClaudeWebDiscovery({
      client: {
        create: (body) =>
          client.messages.create(
            body as unknown as Anthropic.MessageCreateParamsNonStreaming,
          ) as unknown as ReturnType<MessagesClient["create"]>,
      },
      model: env.DISCOVERY_MODEL?.trim() || undefined,
      maxSearches: env.DISCOVERY_MAX_SEARCHES ? Number(env.DISCOVERY_MAX_SEARCHES) : undefined,
    });
  }
  return {
    name: "unconfigured",
    async search() {
      throw new DiscoveryNotConfiguredError();
    },
  };
}
