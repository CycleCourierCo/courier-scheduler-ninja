// No-login driver photo page. The driver's own six-digit PIN is the credential:
// every action re-checks it, that the driver is still active, and the lockout.
// Returns only the bike name and tracking number — never customer details.
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { z } from "npm:zod@3.23.8";
import {
  allowedStages, canDriverRemovePhoto, driverSeesPhoto, STAGE_TAKEN_MESSAGE, stageTakenByOther, DRIVER_PHOTO_BUCKET, driverPhotoPath, isPhotoPin, isSideSection, MAX_PHOTOS_PER_PART, MAX_PHOTOS_PER_SECTION,
  parseDriverPhotoPath, PHOTO_SECTIONS, photoSaveError, photoStage, PIN_ATTEMPT_LIMIT, PIN_ATTEMPT_WINDOW_MS, SIDE_PARTS, slotKey,
  type PhotoSection, type PhotoStage, type SidePart, type SlotCounts,
} from "../_shared/driverPhotos.ts";
import { pinHash } from "../_shared/driverPhotoPin.ts";

const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
/** Expected refusals come back as 200 with a code the page can act on. */
const refuse = (code: string, message: string) => json({ ok: false, code, message });

const Stage = z.enum(["collection", "delivery"]);
const Section = z.enum(PHOTO_SECTIONS);
const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("check"), pin: z.string() }),
  z.object({ action: z.literal("lookup"), pin: z.string(), ref: z.string().trim().regex(/^[A-Za-z0-9-]{6,64}$/), stage: Stage.optional() }),
  z.object({ action: z.literal("reserve"), pin: z.string(), order_id: z.string().uuid(), stage: Stage, section: Section, part: z.enum(SIDE_PARTS).optional(), count: z.number().int().min(1).max(MAX_PHOTOS_PER_SECTION) }),
  z.object({ action: z.literal("save"), pin: z.string(), order_id: z.string().uuid(), stage: Stage, paths: z.array(z.string().max(200)).min(1).max(PHOTO_SECTIONS.length * MAX_PHOTOS_PER_SECTION) }),
  z.object({ action: z.literal("remove"), pin: z.string(), order_id: z.string().uuid(), stage: Stage, path: z.string().max(200) }),
]);

const ORDER_FIELDS = "id, tracking_number, status, order_collected, order_delivered, updated_at, bikes, bike_brand, bike_model, bike_quantity";
const bikeName = (o: any) => {
  const names = (Array.isArray(o.bikes) ? o.bikes : []).map((b: any) => `${b?.brand || ""} ${b?.model || ""}`.trim()).filter(Boolean);
  return names.join(", ") || `${o.bike_brand || ""} ${o.bike_model || ""}`.trim() || "Bike";
};
const clientIp = (req: Request) =>
  (req.headers.get("cf-connecting-ip") || (req.headers.get("x-forwarded-for") || "").split(",")[0] || "unknown").trim().slice(0, 64);

async function sectionCounts(db: any, orderId: string, stage: PhotoStage) {
  const { data, error } = await db.from("driver_bike_photos").select("section, part, path, driver_id, created_at").eq("order_id", orderId).eq("stage", stage).order("created_at");
  if (error) throw error;
  // Keyed by slot: a side's part, or the whole section (side photos from before parts existed sit under the section).
  const counts: SlotCounts = {};
  for (const r of data ?? []) { const k = slotKey(r.section, r.part); counts[k] = (counts[k] ?? 0) + 1; }
  return { counts, rows: (data ?? []) as { section: PhotoSection; part: SidePart | null; path: string; driver_id: string | null }[] };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  if (Number(req.headers.get("content-length") || 0) > 16384) return json({ error: "Request too large" }, 413);
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: parsed.error.flatten().fieldErrors }, 400);
  const body = parsed.data;

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  try {
    // ---- Who is this? ----
    const ip = clientIp(req);
    const since = new Date(Date.now() - PIN_ATTEMPT_WINDOW_MS).toISOString();
    const { count: tries, error: triesError } = await db.from("driver_photo_pin_attempts")
      .select("id", { count: "exact", head: true }).eq("ip", ip).gte("attempted_at", since);
    if (triesError) throw triesError;
    if ((tries ?? 0) >= PIN_ATTEMPT_LIMIT) return refuse("locked", "Too many wrong PINs. Wait 15 minutes and try again.");

    let driver: { id: string; name: string } | null = null;
    if (isPhotoPin(body.pin)) {
      const { data: pinRow } = await db.from("driver_photo_pins").select("driver_id").eq("pin_hash", await pinHash(body.pin)).maybeSingle();
      if (pinRow) {
        const { data: p } = await db.from("profiles").select("id, name, is_active, account_status").eq("id", pinRow.driver_id).maybeSingle();
        if (p && p.is_active !== false && !["suspended", "rejected"].includes(String(p.account_status))) {
          driver = { id: p.id, name: String(p.name || "Driver").trim() };
        }
      }
    }
    if (!driver) {
      await db.from("driver_photo_pin_attempts").insert({ ip });
      await db.from("driver_photo_pin_attempts").delete().lt("attempted_at", new Date(Date.now() - 24 * 3600 * 1000).toISOString());
      return refuse("bad_pin", "That PIN isn't right. Check it and try again.");
    }
    const firstName = driver.name.split(/\s+/)[0];
    if (body.action === "check") return json({ ok: true, driver: firstName });

    // ---- Which bike? ----
    const orderQuery = db.from("orders").select(ORDER_FIELDS);
    const { data: order, error: orderError } = body.action === "lookup"
      ? await orderQuery.eq("tracking_number", body.ref.toUpperCase()).maybeSingle()
      : await orderQuery.eq("id", body.order_id).maybeSingle();
    if (orderError) throw orderError;
    if (!order) return refuse("not_found", "No booking matches that label. Scan it again or type the tracking number.");

    const natural = photoStage(order);
    const stages = allowedStages(order, Date.now());

    if (body.action === "lookup") {
      const stage = (body.stage && stages.includes(body.stage) ? body.stage : stages[0]) ?? null;
      const base = { ok: true, driver: firstName, order_id: order.id, tracking_number: order.tracking_number, bike: bikeName(order), bikes: Number(order.bike_quantity) || 1, state: natural, stages, stage };
      if (!stage) return json({ ...base, counts: {}, others: {}, saved: [] });
      const { counts, rows } = await sectionCounts(db, order.id, stage);
      // Another driver did this stage: nothing about their photos is sent, and nothing can be added.
      if (stageTakenByOther(rows.map((r) => r.driver_id), driver.id)) return json({ ...base, taken: true, counts: {}, others: {}, saved: [] });
      let saved: { section: PhotoSection; part: SidePart | null; url: string; path: string; mine: boolean }[] = [];
      // Only this driver's own photos are linked; other drivers' photos are reported as a number per slot.
      const own = rows.filter((r) => driverSeesPhoto(r.driver_id, driver.id));
      const others: SlotCounts = {};
      for (const r of rows) if (!driverSeesPhoto(r.driver_id, driver.id)) { const k = slotKey(r.section, r.part); others[k] = (others[k] ?? 0) + 1; }
      if (own.length) {
        const { data: signed } = await db.storage.from(DRIVER_PHOTO_BUCKET).createSignedUrls(own.map((r) => r.path), 900);
        const urls = new Map((signed ?? []).map((s: any) => [s.path, s.signedUrl]));
        saved = own.map((r) => ({ section: r.section, part: r.part, url: urls.get(r.path) as string, path: r.path, mine: canDriverRemovePhoto(r.driver_id, driver.id, stage, stages) })).filter((r) => !!r.url);
      }
      return json({ ...base, counts, others, saved });
    }

    if (!stages.includes(body.stage)) return refuse("stage_closed", natural === "cancelled" ? "This booking was cancelled." : "Photos for this stage can no longer be added.");

    if (body.action === "reserve") {
      const { counts, rows: taken } = await sectionCounts(db, order.id, body.stage);
      if (stageTakenByOther(taken.map((r) => r.driver_id), driver.id)) return refuse("taken", STAGE_TAKEN_MESSAGE);
      const part = body.part ?? null;
      if (isSideSection(body.section) !== !!part) return refuse("rule", "Choose rear, middle or front for photos of the bike's side.");
      const limit = part ? MAX_PHOTOS_PER_PART : MAX_PHOTOS_PER_SECTION;
      if ((counts[slotKey(body.section, part)] ?? 0) + body.count > limit) return refuse("section_full", `This ${part ? "part" : "section"} can have at most ${limit} photos.`);
      const uploads: { path: string; token: string }[] = [];
      for (let i = 0; i < body.count; i++) {
        const path = driverPhotoPath(order.id, body.stage, body.section, crypto.randomUUID(), part);
        const { data, error } = await db.storage.from(DRIVER_PHOTO_BUCKET).createSignedUploadUrl(path);
        if (error || !data?.token) throw error ?? new Error("no upload token");
        uploads.push({ path, token: data.token });
      }
      return json({ ok: true, uploads });
    }

    if (body.action === "remove") {
      const at = parseDriverPhotoPath(body.path, order.id);
      if (!at || at.stage !== body.stage) return refuse("bad_photo", "That photo doesn't belong to this bike.");
      const { data: row, error: rowError } = await db.from("driver_bike_photos").select("id, driver_id").eq("order_id", order.id).eq("path", body.path).maybeSingle();
      if (rowError) throw rowError;
      if (!row) return json({ ok: true, removed: 0 });
      if (!canDriverRemovePhoto(row.driver_id, driver.id, body.stage, stages)) return refuse("not_yours", "Only the driver who took this photo can remove it.");
      // File first: if the row delete then fails, trying again finishes the job.
      const { error: fileError } = await db.storage.from(DRIVER_PHOTO_BUCKET).remove([body.path]);
      if (fileError) throw fileError;
      const { error: deleteError } = await db.from("driver_bike_photos").delete().eq("id", row.id);
      if (deleteError) throw deleteError;
      return json({ ok: true, removed: 1 });
    }

    // ---- save ----
    const paths = [...new Set(body.paths)];
    const adding: SlotCounts = {};
    const rows: { order_id: string; stage: PhotoStage; section: PhotoSection; part: SidePart | null; path: string; driver_id: string; driver_name: string }[] = [];
    for (const path of paths) {
      const at = parseDriverPhotoPath(path, order.id);
      if (!at || at.stage !== body.stage) return refuse("bad_photo", "One of the photos doesn't belong to this bike. Take it again.");
      rows.push({ order_id: order.id, stage: at.stage, section: at.section, part: at.part, path, driver_id: driver.id, driver_name: driver.name });
    }
    const { rows: existing, counts: savedCounts } = await sectionCounts(db, order.id, body.stage);
    const already = new Set(existing.map((r) => r.path));
    const fresh = rows.filter((r) => !already.has(r.path));
    for (const r of fresh) { const k = slotKey(r.section, r.part); adding[k] = (adding[k] ?? 0) + 1; }
    if (fresh.length) {
      if (stageTakenByOther(existing.map((r) => r.driver_id), driver.id)) return refuse("taken", STAGE_TAKEN_MESSAGE);
      const problem = photoSaveError(savedCounts, adding);
      if (problem) return refuse("rule", problem);
      // Every file must really be in storage before it is recorded.
      const folderOf = (path: string) => path.slice(0, path.lastIndexOf("/"));
      for (const folder of new Set(fresh.map((r) => folderOf(r.path)))) {
        const { data: files, error } = await db.storage.from(DRIVER_PHOTO_BUCKET).list(folder, { limit: 200 });
        if (error) throw error;
        const names = new Set((files ?? []).map((f: any) => f.name));
        if (fresh.some((r) => folderOf(r.path) === folder && !names.has(r.path.split("/").pop()!))) {
          return refuse("missing_upload", "A photo didn't finish uploading. Tap Save again.");
        }
      }
      const { error } = await db.from("driver_bike_photos").upsert(fresh, { onConflict: "path", ignoreDuplicates: true });
      if (error) throw error;
    }
    return json({ ok: true, saved: fresh.length });
  } catch {
    console.error("driver-photos: request failed");
    return json({ error: "Something went wrong. Try again." }, 500);
  }
});
