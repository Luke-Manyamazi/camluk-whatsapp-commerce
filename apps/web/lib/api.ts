import { supabase } from "@/lib/supabase";
import { demoFetch, isDemoMode } from "@/lib/demo";

const API_URL = (
  process.env.NEXT_PUBLIC_API_URL || "https://camluk-whatsapp-commerce-api.onrender.com"
).replace(/\/$/, "");

const ACTIVE_BUSINESS_KEY = "camluk.activeBusinessId";

export function getActiveBusinessId(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(ACTIVE_BUSINESS_KEY);
}

export function setActiveBusinessId(businessId: string): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(ACTIVE_BUSINESS_KEY, businessId);
  window.dispatchEvent(new CustomEvent("camluk:business-changed", { detail: businessId }));
}

export function clearActiveBusinessId(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(ACTIVE_BUSINESS_KEY);
  window.dispatchEvent(new CustomEvent("camluk:business-changed", { detail: null }));
}

/** An API error response, with its status and JSON body (for fields beyond `message`). */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly data: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  // The live demo answers from sample data and never calls the API.
  if (isDemoMode()) return (await demoFetch(path, options)) as T;
  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (!session?.access_token) {
    throw new Error("You are not authenticated.");
  }

  const headers = new Headers(options.headers);
  headers.set("Authorization", `Bearer ${session.access_token}`);

  const activeBusinessId = getActiveBusinessId();
  if (activeBusinessId) headers.set("X-Business-Id", activeBusinessId);

  if (options.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers,
  });

  const contentType = response.headers.get("content-type") || "";
  const data = contentType.includes("application/json")
    ? await response.json()
    : await response.text();

  if (!response.ok) {
    const message =
      typeof data === "object" && data !== null ? data.message || data.error : undefined;

    throw new ApiError(
      message || `API request failed (${response.status}).`,
      response.status,
      data,
    );
  }

  return data as T;
}
