// The live part of the customer tracking page: read through the public tracking-live function.
import { supabase } from "@/integrations/supabase/client";
import type { Side, TrackStep } from "@/lib/trackingLive";

export interface LiveView {
  found: boolean; history_only: boolean; cancelled: boolean; side: Side | null; ref: string; bike: string;
  leg: {
    type: "pickup" | "delivery"; done: boolean; date: string | null; slot: { start: string; end: string } | null;
    today: boolean; started: boolean; on_the_way: boolean; stops_away: number | null; driver: string | null;
    window: { from: string; to: string; in_slot: boolean | null } | null;
  };
  steps: TrackStep[];
  map: { stop: { lat: number; lon: number }; position: { lat: number; lon: number; at: string } | null; polyline: string | null } | null;
  photo_count: number;
  condition: Array<{ stage: "collection" | "delivery"; photos: string[]; marks: string[] }> | null;
  notes: { value: string; editable: boolean } | null;
  /** The last visit we couldn't complete, while it is still waiting to be rebooked. Photos only after the postcode check. */
  missed?: { date: string | null; time: string; waited_min: number | null; photos: string[]; has_photo: boolean; rebook_path: string } | null;
}

async function call<T>(body: Record<string, unknown>): Promise<{ data: T | null; status: number }> {
  const { data, error } = await supabase.functions.invoke("tracking-live", { body });
  if (!error) return { data: data as T, status: 200 };
  const res = (error as any).context as Response | undefined;
  let parsed: T | null = null;
  try { parsed = res ? ((await res.json()) as T) : null; } catch { /* no body */ }
  return { data: parsed, status: res?.status ?? 500 };
}

export async function getLiveView(tracking: string, key: string | null): Promise<LiveView | null> {
  const { data, status } = await call<LiveView>({ action: "view", tracking, ...(key ? { key } : {}) });
  if (status === 404 || status === 400) return null;
  if (status !== 200 || !data) throw new Error("Live tracking didn't load.");
  return data;
}

export async function verifyLivePostcode(tracking: string, postcode: string): Promise<{ key: string | null; rateLimited: boolean }> {
  const { data, status } = await call<{ verified?: boolean; key?: string }>({ action: "verify", tracking, postcode });
  if (status === 429) return { key: null, rateLimited: true };
  if (status !== 200) throw new Error("The postcode couldn't be checked. Try again.");
  return { key: data?.verified && data.key ? data.key : null, rateLimited: false };
}

export async function saveStopNotes(tracking: string, key: string, notes: string): Promise<string> {
  const { data, status } = await call<{ ok?: boolean; notes?: string; error?: string }>({ action: "notes", tracking, key, notes });
  if (status !== 200 || !data?.ok) throw new Error(typeof data?.error === "string" ? data.error : "Your notes didn't save. Try again.");
  return data.notes ?? "";
}
