// Sends what a driver captured at a stop: photos, signature, then the finish itself.
// Every step can be repeated safely, so a stop saved with no signal is simply sent again later.
import { supabase } from "@/integrations/supabase/client";
import { DRIVER_PHOTO_BUCKET, driverPhotoPath, type PhotoSection, type SidePart } from "@/lib/driverPhotos";
import { DAMAGE_PHOTO_BUCKET } from "@/lib/damageCheck";
import { isExistingObjectError, uploadProof, currentPosition } from "@/lib/driverApp/native";
import { stopDamagePath, type CaptureScan, type StopCapture } from "@/lib/driverApp/atStop";

/** The office refused the stop for a reason the driver can put right (a missing photo, a check not done). */
export class StopRefused extends Error {}

export async function put(bucket: string, path: string, blob: Blob) {
  const { error } = await supabase.storage.from(bucket).upload(path, blob, { contentType: "image/jpeg", upsert: false });
  // The path carries the photo's own id, so a file already there is this same photo from an earlier try.
  if (error && !isExistingObjectError(error)) throw new Error("A photo didn't upload");
}

const photoPath = (c: StopCapture, p: { id: string; slot: string }) => {
  const [section, part] = p.slot.split(":");
  return driverPhotoPath(c.orderId, c.leg === "pickup" ? "collection" : "delivery", section as PhotoSection, p.id, (part as SidePart) || null);
};

export async function refusal(error: unknown): Promise<string | null> {
  const res = (error as { context?: unknown } | null)?.context as Response | undefined;
  if (!res || typeof res.clone !== "function" || res.status >= 500) return null;
  try {
    const body = await res.clone().json();
    return typeof body?.error === "string" ? body.error : null;
  } catch { return null; }
}

/** Uploads everything for one finished stop and tells the office. Returns the booking's new status. */
export async function sendCapture(c: StopCapture): Promise<string> {
  if (!c.capturedAt) throw new Error("This stop isn't finished yet");
  for (const p of c.photos) await put(DRIVER_PHOTO_BUCKET, photoPath(c, p), p.blob);
  for (const m of c.marks) for (const p of m.photos) await put(DAMAGE_PHOTO_BUCKET, stopDamagePath(c.orderId, p.id), p.blob);
  const pos = await currentPosition();
  await uploadProof({
    id: c.proofId, orderId: c.orderId, stopType: c.leg, photos: [], signature: c.signature, recipientName: c.signerName.trim(),
    note: "", lat: pos?.lat ?? null, lng: pos?.lng ?? null, capturedAt: c.capturedAt, driverId: c.driverId,
  }, c.driverId);
  const { data, error } = await supabase.functions.invoke("leg-event", {
    body: {
      event: "completed", order_id: c.orderId, leg: c.leg, proof_id: c.proofId, captured_at: c.capturedAt,
      photos: c.photos.map((p) => photoPath(c, p)),
      damage: {
        id: c.damageId, none: c.damageNone,
        marks: c.marks.map((m) => ({ x: m.x, y: m.y, note: m.note.trim(), photo_paths: m.photos.map((p) => stopDamagePath(c.orderId, p.id)) })),
      },
      ebike_checks: c.ebikeChecks, paid_confirmed_at: c.paidConfirmedAt, code_given_at: c.codeGivenAt,
      scans: c.scans.map(({ id, ref, via, at }) => ({ id, ref, via, at })),
      ...(c.leg === "pickup" && c.slots ? { slots: c.slots } : {}),
      ...(c.itemsToSend ? { accessories: c.itemsToSend } : {}),
    },
  });
  if (error) {
    const why = await refusal(error);
    if (why) throw new StopRefused(why);
    throw new Error("Couldn't reach the office");
  }
  if (data?.ok !== true) throw new Error("Couldn't reach the office");
  return String(data.status ?? "");
}

/** Logs label scans straight away (best effort), so a wrong bike is on record even if the stop is never finished. */
export async function logScans(c: Pick<StopCapture, "orderId" | "leg">, scans: CaptureScan[]): Promise<boolean> {
  if (!scans.length) return true;
  const { data, error } = await supabase.functions.invoke("leg-event", {
    body: { event: "scan", order_id: c.orderId, leg: c.leg, scans: scans.map(({ id, ref, via, at }) => ({ id, ref, via, at })) },
  });
  return !error && data?.ok === true;
}

export interface CollectionPhotos { photos: Array<{ slot: string; url: string }>; collectedAt: string | null; collectedBy: string | null }
/** The photos taken when a bike on today's route was collected. Needs signal: the links are made fresh each time. */
export async function getCollectionPhotos(orderId: string): Promise<CollectionPhotos> {
  if (typeof navigator !== "undefined" && navigator.onLine === false) throw new Error("Collection photos need signal. Try again when you have some.");
  const { data, error } = await supabase.functions.invoke("leg-event", { body: { event: "collection_photos", order_id: orderId } });
  if (error || data?.ok !== true) throw new Error((error && (await refusal(error))) || "Couldn't load the collection photos. Check your signal and try again.");
  return { photos: Array.isArray(data.photos) ? data.photos : [], collectedAt: data.collected_at ?? null, collectedBy: data.collected_by ?? null };
}

// ---- Staff side: what the driver recorded when a stop was finished in the driver app ----

export interface StopRecord {
  leg: "pickup" | "delivery"; at: string; driver: string | null; damageNote: string | null;
  signer: string | null; signatureUrl: string | null;
  payment: { at: string; phone: string | null; driver: string | null } | null;
  codeGivenAt: string | null;
  ebikeItems: Record<string, boolean> | null;
  /** What came with the bike; at delivery each one says whether it was handed over. Null when not recorded. */
  items: Array<{ label: string; handed?: boolean }> | null;
  marks: Array<{ note: string; isNew: boolean; photos: string[] }>;
  label: "scan" | "manual" | null; wrongScans: number;
}

export async function listStopRecords(orderId: string): Promise<StopRecord[]> {
  const db = supabase as any;
  const { data: legs, error } = await db.from("leg_events").select("leg_type, driver_name, captured_at, created_at, note, proof_id, accessories")
    .eq("order_id", orderId).eq("event", "completed").order("created_at");
  if (error) throw error;
  if (!legs?.length) return [];
  const [proofs, payments, marks, checks, scans, order] = await Promise.all([
    db.from("delivery_proofs").select("id, signature_path, recipient_name").in("id", legs.map((l: any) => l.proof_id).filter(Boolean)),
    db.from("payment_confirmations").select("leg_type, confirmed_at, phone, driver_name").eq("order_id", orderId),
    db.from("bike_damage_marks").select("context, marks").eq("order_id", orderId).in("context", ["collection", "delivery"]),
    db.from("handover_checks").select("stage, items").eq("order_id", orderId).in("stage", ["collection", "delivery"]),
    db.from("label_scans").select("result, created_at").eq("order_id", orderId).eq("action", "stop_scan"),
    db.from("orders").select("collection_code_given_at").eq("id", orderId).maybeSingle(),
  ]);
  const failed = [proofs, payments, marks, checks, scans, order].find((r) => r.error);
  if (failed) throw failed.error;

  const sign = async (bucket: string, paths: string[]) => {
    if (!paths.length) return {} as Record<string, string>;
    const { data } = await supabase.storage.from(bucket).createSignedUrls(paths, 3600);
    return Object.fromEntries((data ?? []).filter((s) => s.path && s.signedUrl).map((s) => [s.path!, s.signedUrl]));
  };
  const sigUrls = await sign("delivery-proofs", (proofs.data ?? []).map((p: any) => p.signature_path).filter(Boolean));
  const markUrls = await sign(DAMAGE_PHOTO_BUCKET, (marks.data ?? []).flatMap((m: any) => (m.marks ?? []).flatMap((k: any) => k.photo_paths ?? [])));

  return legs.map((l: any): StopRecord => {
    const stage = l.leg_type === "pickup" ? "collection" : "delivery";
    const proof = (proofs.data ?? []).find((p: any) => p.id === l.proof_id);
    const pay = (payments.data ?? []).find((p: any) => p.leg_type === l.leg_type);
    // Scans for this leg are the ones made before it was finished (and after the collection, for a delivery).
    const results = (scans.data ?? []).map((s: any) => s.result as string);
    return {
      leg: l.leg_type, at: l.captured_at ?? l.created_at, driver: l.driver_name, damageNote: l.note,
      signer: proof?.recipient_name ?? null, signatureUrl: proof?.signature_path ? sigUrls[proof.signature_path] ?? null : null,
      payment: pay ? { at: pay.confirmed_at, phone: pay.phone, driver: pay.driver_name } : null,
      codeGivenAt: l.leg_type === "pickup" ? order.data?.collection_code_given_at ?? null : null,
      items: Array.isArray(l.accessories) ? l.accessories : null,
      ebikeItems: (checks.data ?? []).find((c: any) => c.stage === stage)?.items ?? null,
      marks: (marks.data ?? []).filter((m: any) => m.context === stage).flatMap((m: any) => (m.marks ?? []).map((k: any) => ({
        note: String(k.note ?? ""), isNew: k.is_new === true, photos: (k.photo_paths ?? []).map((p: string) => markUrls[p]).filter(Boolean),
      }))),
      label: results.includes("ok") ? "scan" : results.includes("manual") ? "manual" : null,
      wrongScans: results.filter((r: string) => r === "wrong_stop").length,
    };
  });
}
