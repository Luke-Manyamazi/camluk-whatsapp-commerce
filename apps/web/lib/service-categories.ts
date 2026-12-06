/**
 * Camluk's service categories with display labels (camluk.co.za, December 2026).
 * Keep in sync with apps/api/src/services/service-categories.ts.
 */
export const SERVICE_CATEGORY_OPTIONS = [
  { value: "business-software", label: "Business Software" },
  { value: "ai-automation", label: "AI, Automation & Cloud" },
  { value: "whatsapp-commerce", label: "WhatsApp Commerce" },
  { value: "web-development", label: "Web Development" },
  { value: "it-support", label: "IT Support & Systems" },
  { value: "ai-products", label: "AI Products (NuSite, Chenesa)" },
  { value: "training", label: "Camluk Academy" },
  { value: "general", label: "General" },
  { value: "cloud-deployment", label: "Cloud & Deployment (legacy)" },
] as const;

export function serviceCategoryLabel(category: string | null): string {
  if (!category) return "Not specified";
  return (
    SERVICE_CATEGORY_OPTIONS.find((option) => option.value === category)?.label ??
    category
      .split("-")
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
      .join(" ")
  );
}
