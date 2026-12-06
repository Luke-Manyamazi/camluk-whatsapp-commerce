/**
 * Camluk's service categories, aligned with camluk.co.za (December 2026).
 * Keep in sync with apps/web/lib/service-categories.ts.
 * "cloud-deployment" is kept so existing leads remain valid; new cloud work is part of
 * "ai-automation" ("AI, Automation & Cloud" on the website).
 */
export const SERVICE_CATEGORIES = [
  "general",
  "business-software",
  "ai-automation",
  "whatsapp-commerce",
  "web-development",
  "it-support",
  "ai-products",
  "training",
  "cloud-deployment",
] as const;

export type ServiceCategory = (typeof SERVICE_CATEGORIES)[number];

export function isServiceCategory(value: unknown): value is ServiceCategory {
  return typeof value === "string" && (SERVICE_CATEGORIES as readonly string[]).includes(value);
}

/** Best-effort category from an inbound message; null when nothing clearly matches. */
export function inferServiceCategory(
  inputText: string,
): Exclude<ServiceCategory, "general"> | null {
  const text = inputText.toLowerCase();
  if (
    /\b(whatsapp (bot|commerce|orders?|business)|order(s|ing)? (on|via|through) whatsapp)\b/.test(
      text,
    )
  )
    return "whatsapp-commerce";
  if (/\b(course|courses|training|academy|learn computers?|computer lessons?)\b/.test(text))
    return "training";
  if (/\b(nusite|chenesa|email cleaner|clean (my )?inbox)\b/.test(text)) return "ai-products";
  if (
    /\b(it support|tech(nical)? support|laptop|printer|microsoft 365|office 365|network|wi-?fi|backup|virus|computer (is )?(slow|broken|not working))\b/.test(
      text,
    )
  )
    return "it-support";
  if (
    /\b(website|web site|websites|web design|web development|online store|ecommerce|e-commerce|landing page)\b/.test(
      text,
    )
  )
    return "web-development";
  if (
    /\b(software|system|pos|point of sale|inventory|stock system|booking system|school management|business system|dashboard)\b/.test(
      text,
    )
  )
    return "business-software";
  if (
    /\b(ai|artificial intelligence|automation|automate|chatbot|workflow automation|aws|cloud|hosting|deploy(ment)?)\b/.test(
      text,
    )
  )
    return "ai-automation";
  return null;
}
