/**
 * Turns an objective written as a sentence ("Find logistics firms in Cape Town that
 * could use WhatsApp ordering") into a directory-style business search ("logistics
 * companies in Cape Town", region ZA). Directory search engines match business names
 * and categories, so a full sentence usually returns nothing.
 *
 * Used by the demo model; a real model writes its own queries but gets the same
 * guidance through the discovery.search tool description.
 */

export interface BusinessSearch {
  query: string;
  regionCode: string;
}

interface Place {
  name: string;
  regionCode: string;
  pattern: RegExp;
}

// Cities first so "Cape Town" wins over "South Africa" when both are mentioned.
const PLACES: Place[] = [
  { name: "Harare", regionCode: "ZW", pattern: /\bharare\b/i },
  { name: "Bulawayo", regionCode: "ZW", pattern: /\bbulawayo\b/i },
  { name: "Mutare", regionCode: "ZW", pattern: /\bmutare\b/i },
  { name: "Gweru", regionCode: "ZW", pattern: /\bgweru\b/i },
  { name: "Johannesburg", regionCode: "ZA", pattern: /\b(johannesburg|joburg|jozi)\b/i },
  { name: "Cape Town", regionCode: "ZA", pattern: /\bcape\s*town\b/i },
  { name: "Durban", regionCode: "ZA", pattern: /\bdurban\b/i },
  { name: "Pretoria", regionCode: "ZA", pattern: /\b(pretoria|tshwane)\b/i },
  { name: "Sandton", regionCode: "ZA", pattern: /\bsandton\b/i },
  { name: "Gaborone", regionCode: "BW", pattern: /\bgaborone\b/i },
  { name: "Lusaka", regionCode: "ZM", pattern: /\blusaka\b/i },
  { name: "Maputo", regionCode: "MZ", pattern: /\bmaputo\b/i },
  { name: "Windhoek", regionCode: "NA", pattern: /\bwindhoek\b/i },
  { name: "Nairobi", regionCode: "KE", pattern: /\bnairobi\b/i },
  // Tolerates common misspellings such as "South Arica" or "Sout Africa".
  { name: "South Africa", regionCode: "ZA", pattern: /\bsouth?\s+af?r?[a-z]?ica\b|\bRSA\b/i },
  { name: "Zimbabwe", regionCode: "ZW", pattern: /\bzimb[a-z]*\b/i },
  { name: "Botswana", regionCode: "BW", pattern: /\bbotswana\b/i },
  { name: "Zambia", regionCode: "ZM", pattern: /\bzambia\b/i },
  { name: "Mozambique", regionCode: "MZ", pattern: /\bmozambique\b/i },
  { name: "Namibia", regionCode: "NA", pattern: /\bnamibia\b/i },
  { name: "Kenya", regionCode: "KE", pattern: /\bkenya\b/i },
];

const SEGMENTS: Array<{ query: string; pattern: RegExp }> = [
  { query: "logistics companies", pattern: /\b(logistic|courier|freight|transport|haulage)/i },
  { query: "private schools", pattern: /\b(school|college|academy|education)/i },
  { query: "medical clinics", pattern: /\b(clinic|medical|health|doctor|dental|hospital)/i },
  { query: "pharmacies", pattern: /\bpharmac/i },
  { query: "restaurants", pattern: /\b(restaurant|food|takeaway|catering|cafe)/i },
  { query: "hotels and lodges", pattern: /\b(hotel|lodge|guest\s*house|hospitality|tourism)/i },
  { query: "retail shops", pattern: /\b(retail|shop|store|boutique|supermarket)/i },
  { query: "hardware stores", pattern: /\bhardware/i },
  { query: "real estate agencies", pattern: /\b(real\s*estate|property|estate\s*agent)/i },
  { query: "law firms", pattern: /\b(law|legal|attorney)/i },
  { query: "accounting firms", pattern: /\b(account|bookkeep|audit|tax)/i },
  { query: "manufacturing companies", pattern: /\bmanufactur/i },
  { query: "agricultural suppliers", pattern: /\b(farm|agri|agro)/i },
  { query: "construction companies", pattern: /\b(construct|building|contractor)/i },
  { query: "insurance brokers", pattern: /\binsuran/i },
  { query: "beauty salons", pattern: /\b(salon|beauty|spa|barber)/i },
  { query: "car dealerships", pattern: /\b(car\s*dealer|motor|vehicle|automotive)/i },
];

/**
 * When the objective names no industry, search for businesses most likely to need the
 * service it mentions (Camluk's ideal customers for that offering).
 */
const SERVICE_SEGMENTS: Array<{ query: string; pattern: RegExp }> = [
  { query: "retail shops", pattern: /whatsapp|commerce|order/i },
  { query: "logistics companies", pattern: /\b(ai|automat\w*|workflows?)\b/i },
  { query: "small businesses", pattern: /./ },
];

export function businessSearchFromObjective(
  objective: string,
  defaultRegion = "ZW",
): BusinessSearch {
  const text = objective.slice(0, 2000);
  const place = PLACES.find((candidate) => candidate.pattern.test(text));
  const segment =
    SEGMENTS.find((candidate) => candidate.pattern.test(text)) ??
    SERVICE_SEGMENTS.find((candidate) => candidate.pattern.test(text))!;
  const regionCode = place?.regionCode ?? defaultRegion;
  const where = place?.name ?? (defaultRegion === "ZW" ? "Harare" : "");
  return {
    query: where ? `${segment.query} in ${where}` : segment.query,
    regionCode,
  };
}
