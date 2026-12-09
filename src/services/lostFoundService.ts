import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";

export type LostFoundItem = Tables<"lost_found_items"> & { stage: string; posted_tracking: string | null; stage_changed_at: string };
export const LOST_FOUND_STAGES = [
  { key: "lost", label: "Lost" },
  { key: "looked", label: "Looked" },
  { key: "found", label: "Found" },
  { key: "posted", label: "Posted" },
  { key: "compensating", label: "Compensating" },
] as const;
export type LostFoundStage = typeof LOST_FOUND_STAGES[number]["key"];
export const stageLabel = (stage: string) => LOST_FOUND_STAGES.find(s => s.key === stage)?.label ?? stage;
/** An item can only move to Posted with a postage tracking number. */
export function stageChangeError(stage: string, tracking: string | null | undefined) {
  if (!LOST_FOUND_STAGES.some(s => s.key === stage)) return "Unknown stage";
  if (stage === "posted" && !tracking?.trim()) return "Add the postage tracking number first";
  return null;
}
export const LOCATION_CHECKS = [
  { key: "collection_van_checked", label: "Collection van checked" },
  { key: "delivery_van_checked", label: "Delivery van checked" },
  { key: "depot_checked", label: "Depot checked" },
] as const;
export type LocationCheck = typeof LOCATION_CHECKS[number]["key"];
export const lostFoundQueryKey = ["lost-found-items"];

export async function listLostFoundItems(page: number, search: string, stage: string): Promise<{ items: LostFoundItem[]; count: number }> {
  let query = supabase.from("lost_found_items").select("*", { count: "exact" })
    .order("created_at", { ascending: false }).range(page * 30, page * 30 + 29);
  if (search.trim()) query = query.ilike("item_name", `%${search.trim()}%`);
  if (stage !== "all") query = (query as any).eq("stage", stage);
  const { data, error, count } = await query;
  if (error) throw error;
  return { items: (data ?? []) as unknown as LostFoundItem[], count: count ?? 0 };
}

export async function countLostFoundStages(): Promise<Record<string, number>> {
  const counts = await Promise.all(LOST_FOUND_STAGES.map(async stage => {
    const { count, error } = await (supabase.from("lost_found_items").select("id", { count: "exact", head: true }) as any).eq("stage", stage.key);
    if (error) throw error;
    return [stage.key, count ?? 0] as const;
  }));
  return Object.fromEntries(counts);
}

export async function setItemStage(id: string, stage: string, tracking?: string | null) {
  const problem = stageChangeError(stage, tracking);
  if (problem) throw new Error(problem);
  const payload: Record<string, unknown> = { stage };
  if (stage === "posted") payload.posted_tracking = tracking!.trim();
  const { error } = await supabase.from("lost_found_items").update(payload as any).eq("id", id).select("id").single();
  if (error) throw error;
}

export async function setLocationCheck(id: string, key: LocationCheck, checked: boolean) {
  const { data, error } = await supabase.from("lost_found_items")
    .update({ [key]: checked }).eq("id", id).select().single();
  if (error) throw error;
  return data;
}

export function validateItemPhoto(file: Pick<File, "type" | "size">) {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    throw new Error("Choose a JPG, PNG or WebP photo");
  }
  if (file.size > 10 * 1024 * 1024) throw new Error("Photo must be 10 MB or smaller");
}

export async function uploadItemPhoto(id: string, file: File) {
  validateItemPhoto(file);
  const extension = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" }[file.type];
  const path = `${id}/${crypto.randomUUID()}.${extension}`;
  const { error } = await supabase.storage.from("lost-found-photos").upload(path, file, { upsert: false });
  if (error) throw error;
  const { error: saveError } = await supabase.from("lost_found_items").update({ photo_path: path }).eq("id", id).select("id").single();
  if (saveError) {
    await supabase.storage.from("lost-found-photos").remove([path]);
    throw saveError;
  }
}

export async function itemPhotoUrl(path: string) {
  const { data, error } = await supabase.storage.from("lost-found-photos").createSignedUrl(path, 3600);
  if (error) throw error;
  return data.signedUrl;
}