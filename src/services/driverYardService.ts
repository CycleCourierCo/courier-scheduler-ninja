// Reads and saves for the yard stage of the in-house driver app. Every gate is enforced by the database functions called here.
import { supabase } from "@/integrations/supabase/client";
import { toJpeg } from "./issuePhotoService";
import { DAMAGE_PHOTO_BUCKET } from "@/lib/damageCheck";
import type { LoadItem, DamageMark, EbikeChecks } from "@/lib/driverApp/load";
import type { Yard, Position } from "@/lib/driverApp/yard";

const rpc = async <T,>(fn: string, args: Record<string, unknown>): Promise<T> => {
  const { data, error } = await (supabase as any).rpc(fn, args);
  if (error) throw new Error(friendly(error));
  return data as T;
};

/** The database's own plain-English refusals are shown as they are; anything else becomes a generic message. */
export function friendly(error: { message?: string; code?: string }): string {
  const m = error?.message ?? "";
  if (error?.code === "P0001" && m) return m;
  if (error?.code === "42501") return m && !/permission|authoris/i.test(m) ? m : "You don't have access to do that";
  return "That didn't save. Check your signal and try again.";
}

export interface Signoff { signed_at: string; loader_name: string | null; bike_count: number }
export interface YardDay {
  enabled: boolean; assignment_id?: string; route_name?: string; registration?: string | null;
  shift_started_at?: string | null; check_requested_at?: string | null; started_at?: string | null;
  yard?: Yard | null;
  counts?: { deliveries: number; collections: number; swaps: number; paid_collection: number; ebay: number };
  first_time?: string | null; last_time?: string | null;
  load?: LoadItem[]; signoff?: Signoff | null;
}
export interface LoaderVan {
  assignment_id: string; route_name: string; registration: string | null; driver_name: string | null;
  shift_started_at: string | null; check_requested_at: string | null;
  bikes: number; driver_ticked: number; loader_ticked: number; signoff: Signoff | null;
}
export interface LoaderVanDetail {
  assignment_id: string; route_name: string; route_date: string; registration: string | null; driver_name: string | null;
  check_requested_at: string | null; load: LoadItem[]; signoff: Signoff | null;
}
export interface ItemHistory {
  timeline: Array<{ at: string; who: string | null; what: string; detail: string | null }>;
  earlier_marks: Array<{ x: number; y: number; note: string; context: string; at: string; by: string | null }>;
}

export const getYardDay = (date: string) => rpc<YardDay>("driver_yard_day", { p_date: date });
export const startShift = (assignment: string, pos: Position) =>
  rpc<{ inside: boolean; distance_m?: number; shift_started_at?: string }>("driver_start_shift",
    { p_assignment: assignment, p_lat: pos.lat, p_lon: pos.lng, p_accuracy: pos.accuracy ?? null });
export const tickLoaded = (item: string, via: "scan" | "manual", checks?: EbikeChecks | null) =>
  rpc<boolean>("driver_load_tick", { p_item: item, p_via: via, p_checks: checks ?? null });
export const setSlots = (assignment: string, plan: Array<{ id: string; slots: string[] }>, onlyUnplanned = false) =>
  rpc<boolean>("van_load_set_slots", { p_assignment: assignment, p_plan: plan, p_only_unplanned: onlyUnplanned });
/** Tells the office a bike on the loading list can't be found; the bike stays unticked. */
export async function reportMissing(item: string): Promise<string> {
  const at = await rpc<string>("driver_load_missing", { p_item: item });
  // The email goes in the background; the report itself is already saved.
  supabase.functions.invoke("handover-damage-alert", { body: { missing_item_id: item } }).catch(() => {});
  return at;
}
/** Saves a label scanned while loading that isn't on this van. Best effort: the red card is shown either way. */
export const logOffVanScan = (assignment: string, ref: string) =>
  rpc<string>("van_log_off_van_scan", { p_assignment: assignment, p_ref: ref }).catch(() => "error");
export const requestLoaderCheck = (assignment: string) => rpc<string>("driver_request_loader_check", { p_assignment: assignment });
export const startRoute = (assignment: string, pos: Position | null) =>
  rpc<string>("driver_start_route", { p_assignment_id: assignment, p_lat: pos?.lat ?? null, p_lon: pos?.lng ?? null, p_accuracy: pos?.accuracy ?? null });

export const getLoaderVans = (date: string) => rpc<LoaderVan[]>("loader_vans", { p_date: date });
export const getLoaderVan = (assignment: string) => rpc<LoaderVanDetail | null>("loader_van_check", { p_assignment: assignment });
export const loaderCheck = (item: string, via: "scan" | "manual") => rpc<boolean>("loader_check_item", { p_item: item, p_via: via });
export const loaderSignOff = (assignment: string) => rpc<string>("loader_sign_off", { p_assignment: assignment });
export const getItemHistory = (item: string) => rpc<ItemHistory>("van_item_history", { p_item: item });

/**
 * Uploads each new mark's two photos, then records the marks. `uploaded` remembers files already in
 * storage so trying again after a failure never uploads them twice.
 */
export async function reportHandoverDamage(item: Pick<LoadItem, "id" | "order_id">, marks: DamageMark[], uploaded: Map<File, string>): Promise<string> {
  const put = async (file: File) => {
    let path = uploaded.get(file);
    if (!path) {
      path = `${item.order_id}/handover/${crypto.randomUUID()}.jpg`;
      const { error } = await supabase.storage.from(DAMAGE_PHOTO_BUCKET).upload(path, await toJpeg(file), { contentType: "image/jpeg", upsert: false });
      if (error) throw new Error("A photo didn't upload. Check your signal and try again.");
      uploaded.set(file, path);
    }
    return path;
  };
  const payload = [];
  for (const m of marks) {
    payload.push({ x: m.x, y: m.y, note: m.note.trim(), photo_paths: [await put(m.closeUp!), await put(m.wholeBike!)] });
  }
  const id = await rpc<string>("van_handover_damage", { p_item: item.id, p_marks: payload });
  // The office and the previous holder are told in the background; the report itself is already saved.
  supabase.functions.invoke("handover-damage-alert", { body: { mark_id: id } }).catch(() => {});
  return id;
}
