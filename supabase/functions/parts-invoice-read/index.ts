// Reads a supplier invoice (photo or PDF already uploaded to the private parts-invoices
// bucket) and returns suggested stock lines. It never changes stock: staff review the
// lines on screen and save them through parts_stock_receive.
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { z } from "npm:zod@3.23.8";
import { encodeBase64 } from "jsr:@std/encoding@1/base64";
import { GatewayError, streamResponse } from "npm:@lovable.dev/ai-gateway@0.2.1";
import type {} from "../_shared/ai-gateway/models.d.ts";
import { identifyCaller } from "../_shared/staffAuth.ts";

const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const Body = z.object({
  kind: z.enum(["bike", "van"]),
  path: z.string().max(200).regex(/^(bike|van)\/\d{4}-\d{2}-\d{2}\/[0-9a-f-]{36}\.[a-z0-9]{1,5}$/),
});
const MANAGE: Record<string, string[]> = { bike: ["admin", "mechanic", "project_manager"], van: ["admin", "fleet_manager"] };
const MAX_BYTES = 15 * 1024 * 1024;

const SCHEMA = {
  type: "object", additionalProperties: false,
  required: ["supplier", "invoice_ref", "invoice_date", "total", "lines"],
  properties: {
    supplier: { type: ["string", "null"] },
    invoice_ref: { type: ["string", "null"] },
    invoice_date: { type: ["string", "null"], description: "YYYY-MM-DD" },
    total: { type: ["number", "null"], description: "Invoice total excluding VAT if shown, in pounds" },
    lines: {
      type: "array",
      items: {
        type: "object", additionalProperties: false,
        required: ["name", "part_number", "qty", "unit_cost"],
        properties: {
          name: { type: "string" },
          part_number: { type: ["string", "null"] },
          qty: { type: "number" },
          unit_cost: { type: ["number", "null"], description: "Price for one unit excluding VAT, in pounds" },
        },
      },
    },
  },
} as const;

const PROMPT = `Read this supplier invoice for a workshop's parts stock. Return every purchased product line: its description as the name, the supplier's part number or SKU if printed, the quantity, and the price for ONE unit excluding VAT. Leave out delivery, carriage, discounts, VAT and total rows. If a line is sold by volume (for example a 205 litre oil drum), keep quantity as the number of containers and put the size in the name. Use null where something is not printed. Never invent a line. If this is not an invoice or cannot be read, return an empty lines list.`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const caller = await identifyCaller(req);
    if (!caller) return json({ error: "Sign in to read an invoice." }, 401);
    const parsed = Body.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return json({ error: "That invoice file could not be used." }, 400);
    const { kind, path } = parsed.data;
    if (!path.startsWith(`${kind}/`)) return json({ error: "That invoice file could not be used." }, 400);
    if (caller.kind === "user" && !caller.roles.some((r) => MANAGE[kind].includes(r))) return json({ error: "You can't add stock here." }, 403);
    if (caller.kind === "cron") return json({ error: "Not allowed" }, 403);

    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data: file, error } = await sb.storage.from("parts-invoices").download(path);
    if (error || !file) return json({ error: "The invoice file wasn't found. Upload it again." }, 404);
    if (file.size > MAX_BYTES) return json({ error: "That file is too large (15 MB at most)." }, 413);
    const mime = file.type || (path.endsWith(".pdf") ? "application/pdf" : "image/jpeg");
    const dataUrl = `data:${mime};base64,${encodeBase64(new Uint8Array(await file.arrayBuffer()))}`;
    const attachment = mime === "application/pdf"
      ? { type: "input_file" as const, filename: "invoice.pdf", file_data: dataUrl }
      : { type: "input_image" as const, image_url: dataUrl, detail: "high" as const };

    const stream = await streamResponse({
      model: "openai/gpt-6-astra",
      reasoning: { effort: "low" },
      input: [{ role: "user", content: [{ type: "input_text", text: PROMPT }, attachment] }],
      text: { format: { type: "json_schema", name: "supplier_invoice", schema: SCHEMA, strict: true } },
    });
    let text = "";
    for await (const ev of stream) {
      if (ev.type === "response.output_text.delta") text += ev.delta;
    }
    let out: any;
    try { out = JSON.parse(text); } catch { return json({ error: "The invoice couldn't be read. Try a clearer photo or add the parts by hand." }, 422); }

    const lines = (Array.isArray(out?.lines) ? out.lines : []).slice(0, 200)
      .map((l: any) => ({
        name: String(l?.name ?? "").trim().slice(0, 200),
        part_number: l?.part_number ? String(l.part_number).trim().slice(0, 100) : null,
        qty: Number.isFinite(Number(l?.qty)) && Number(l.qty) > 0 ? Math.round(Number(l.qty) * 100) / 100 : 1,
        unit_cost: Number.isFinite(Number(l?.unit_cost)) && l?.unit_cost != null && Number(l.unit_cost) >= 0 ? Math.round(Number(l.unit_cost) * 10000) / 10000 : null,
      }))
      .filter((l: any) => l.name);
    return json({
      supplier: out?.supplier ? String(out.supplier).slice(0, 200) : null,
      invoice_ref: out?.invoice_ref ? String(out.invoice_ref).slice(0, 100) : null,
      invoice_date: /^\d{4}-\d{2}-\d{2}$/.test(String(out?.invoice_date ?? "")) ? out.invoice_date : null,
      total: Number.isFinite(Number(out?.total)) && out?.total != null ? Number(out.total) : null,
      lines,
    });
  } catch (e) {
    if (e instanceof GatewayError) {
      console.error(`parts-invoice-read gateway error [${e.httpStatus ?? ""}] ${e.code ?? ""}`);
      const msg = e.httpStatus === 402 ? "Invoice reading is paused because the workspace has run out of AI credit."
        : e.httpStatus === 429 ? "Invoice reading is busy. Try again in a minute."
        : "The invoice couldn't be read just now. Add the parts by hand or try again.";
      return json({ error: msg }, 502);
    }
    console.error("parts-invoice-read failed");
    return json({ error: "The invoice couldn't be read just now." }, 500);
  }
});
