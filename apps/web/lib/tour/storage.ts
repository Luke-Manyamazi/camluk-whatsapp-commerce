import { supabase } from "@/lib/supabase";
import { isDemoMode } from "@/lib/demo";

export type TourOutcome = "completed" | "skipped";

/**
 * Whether a user has finished or skipped a tour is stored on their account (Supabase user
 * metadata), so it doesn't reappear on another device, and cached in localStorage per user.
 * The demo has no account, so it only uses localStorage.
 */
async function userKey(): Promise<{ id: string | null; key: (tourId: string) => string }> {
  if (isDemoMode()) return { id: null, key: (tourId) => `camluk.tour.${tourId}.demo` };
  const { data } = await supabase.auth.getUser();
  const id = data.user?.id ?? null;
  return { id, key: (tourId) => `camluk.tour.${tourId}.${id ?? "anonymous"}` };
}

function readLocal(key: string): boolean {
  try {
    return Boolean(window.localStorage.getItem(key));
  } catch {
    return false;
  }
}

function writeLocal(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Storage can be unavailable (private mode); the account record still applies.
  }
}

export async function hasSeenTour(tourId: string): Promise<boolean> {
  const { id, key } = await userKey();
  if (readLocal(key(tourId))) return true;
  if (!id) return false;
  const { data } = await supabase.auth.getUser();
  const tours = (data.user?.user_metadata?.tours ?? {}) as Record<string, unknown>;
  if (tours[tourId]) {
    writeLocal(key(tourId), "1");
    return true;
  }
  return false;
}

export async function rememberTour(tourId: string, outcome: TourOutcome): Promise<void> {
  const { id, key } = await userKey();
  writeLocal(key(tourId), outcome);
  if (!id) return;
  const { data } = await supabase.auth.getUser();
  const tours = (data.user?.user_metadata?.tours ?? {}) as Record<string, unknown>;
  await supabase.auth.updateUser({
    data: { tours: { ...tours, [tourId]: { outcome, at: new Date().toISOString() } } },
  });
}
