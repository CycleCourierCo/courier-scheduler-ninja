// Admin-only: set, replace or remove a driver's photo PIN, and say whether one is set.
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { z } from "npm:zod@3.23.8";
import { identifyCaller } from "../_shared/staffAuth.ts";
import { pinHash } from "../_shared/driverPhotoPin.ts";

const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("status"), driver_id: z.string().uuid() }),
  z.object({ action: z.literal("set"), driver_id: z.string().uuid(), pin: z.string().regex(/^\d{6}$/, "A PIN is six digits") }),
  z.object({ action: z.literal("clear"), driver_id: z.string().uuid() }),
]);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const caller = await identifyCaller(req);
  if (!caller || caller.kind !== "user" || !caller.roles.includes("admin")) return json({ error: "Admins only" }, 403);
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: parsed.error.flatten().fieldErrors }, 400);
  const body = parsed.data;
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  try {
    if (body.action === "status") {
      const { data, error } = await db.from("driver_photo_pins").select("updated_at").eq("driver_id", body.driver_id).maybeSingle();
      if (error) throw error;
      return json({ has_pin: !!data, updated_at: data?.updated_at ?? null });
    }
    if (body.action === "clear") {
      const { error } = await db.from("driver_photo_pins").delete().eq("driver_id", body.driver_id);
      if (error) throw error;
      return json({ has_pin: false });
    }
    const hash = await pinHash(body.pin);
    const { data: clash, error: clashError } = await db.from("driver_photo_pins").select("driver_id").eq("pin_hash", hash).neq("driver_id", body.driver_id).maybeSingle();
    if (clashError) throw clashError;
    if (clash) return json({ taken: true });
    const now = new Date().toISOString();
    const { error } = await db.from("driver_photo_pins")
      .upsert({ driver_id: body.driver_id, pin_hash: hash, set_by: caller.userId, updated_at: now }, { onConflict: "driver_id" });
    if (error) {
      if ((error as any).code === "23505") return json({ taken: true });
      throw error;
    }
    return json({ has_pin: true, updated_at: now });
  } catch {
    console.error("driver-photo-pin: request failed");
    return json({ error: "Something went wrong. Try again." }, 500);
  }
});
