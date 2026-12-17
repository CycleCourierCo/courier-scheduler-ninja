import { supabase } from "@/integrations/supabase/client";
import { FunctionsHttpError } from "@supabase/supabase-js";
import type { PartItem, PartKind, PartMovement } from "@/lib/partsInventory";
import type { SupplierPart } from "@/lib/supplierPricing";

const db = supabase as any;
const must = (r: { data: any; error: any }): any => { if (r.error) throw new Error(r.error.message); return r.data; };
const num = (r: any): PartItem => ({ ...r, quantity: Number(r.quantity), reserved_qty: Number(r.reserved_qty),
  unit_cost: r.unit_cost == null ? null : Number(r.unit_cost), sell_price: r.sell_price == null ? null : Number(r.sell_price),
  low_stock_level: r.low_stock_level == null ? null : Number(r.low_stock_level), capacity_litres: r.capacity_litres == null ? null : Number(r.capacity_litres) });

export const partsKey = (kind: PartKind) => ["parts-inventory", kind] as const;

export async function listParts(kind: PartKind): Promise<PartItem[]> {
  const rows = must(await db.from("parts_inventory_items").select("*").eq("kind", kind).is("archived_at", null).order("name").limit(2000));
  return (rows ?? []).map(num);
}

export async function listPartMovements(itemId: string, limit = 200): Promise<PartMovement[]> {
  const rows = must(await db.from("parts_inventory_movements").select("*").eq("item_id", itemId).order("created_at", { ascending: false }).limit(limit));
  return (rows ?? []).map((m: any) => ({ ...m, qty_change: Number(m.qty_change), reserved_change: Number(m.reserved_change), qty_after: Number(m.qty_after) }));
}

export type PartDetails = Pick<PartItem, "name" | "part_number" | "brand" | "category" | "supplier" | "location" | "notes" | "sell_price" | "low_stock_level" | "capacity_litres" | "unit_cost">;
export async function updatePart(id: string, patch: Partial<PartDetails>) {
  must(await db.from("parts_inventory_items").update(patch).eq("id", id));
}
export async function archivePart(id: string) {
  must(await db.from("parts_inventory_items").update({ archived_at: new Date().toISOString() }).eq("id", id));
}

export interface ReceiveLine {
  item_id?: string | null; name?: string; part_number?: string | null; brand?: string | null; category?: string | null; supplier?: string | null; location?: string | null;
  qty: number; unit_cost?: number | null; sell_price?: number | null; low_stock_level?: number | null;
  is_bulk?: boolean; capacity_litres?: number | null; new_barrel?: boolean;
  /** Scanned packet barcode: remembered on the part the first time. */
  barcode?: string | null;
  /** A product from a supplier price list: the server fills in its details and prices, or tops up the part already in stock. */
  supplier_price_id?: string | null;
}
export interface InvoiceMeta { file_path?: string | null; supplier?: string | null; invoice_ref?: string | null; invoice_date?: string | null; total?: number | null }
export async function receiveParts(kind: PartKind, lines: ReceiveLine[], invoice?: InvoiceMeta | null): Promise<{ lines: number; invoice_id: string | null; item_ids: string[] }> {
  return must(await db.rpc("parts_stock_receive", { p_kind: kind, p_lines: lines, p_invoice: invoice ?? null }));
}
/** Everything carrying this barcode in one stock room: parts already in stock, and supplier products. */
export async function lookupBarcode(kind: PartKind, code: string, signal?: AbortSignal): Promise<{ stock: PartItem[]; supplier: SupplierPart[] }> {
  const call = db.rpc("parts_barcode_lookup", { p_kind: kind, p_code: code });
  const data = must(await (signal ? call.abortSignal(signal) : call)) ?? {};
  return {
    stock: (data.stock ?? []).map(num),
    supplier: (data.supplier ?? []).map((r: any) => ({ ...r, trade_price: Number(r.trade_price), srp: r.srp == null ? null : Number(r.srp) })),
  };
}
export async function adjustPart(itemId: string, newQty: number, reason: string) {
  return must(await db.rpc("parts_stock_adjust", { p_item: itemId, p_new_qty: newQty, p_reason: reason }));
}
export async function usePartsOnVan(lines: { item_id: string; qty: number }[], target: { maintenance_log_id?: string; repair_job_id?: string }): Promise<number> {
  return Number(must(await db.rpc("parts_stock_use_on_van", { p_lines: lines, p_maintenance_log_id: target.maintenance_log_id ?? null, p_repair_job_id: target.repair_job_id ?? null }))) || 0;
}

export interface PartsAlertSettings { emails: string[]; whatsapp_numbers: string[] }
export async function getPartsAlertSettings(kind: PartKind): Promise<PartsAlertSettings> {
  const row = must(await db.from("parts_inventory_alert_settings").select("emails, whatsapp_numbers").eq("kind", kind).maybeSingle());
  return { emails: row?.emails ?? [], whatsapp_numbers: row?.whatsapp_numbers ?? [] };
}
export async function savePartsAlertSettings(kind: PartKind, s: PartsAlertSettings) {
  const { data: { user } } = await supabase.auth.getUser();
  must(await db.from("parts_inventory_alert_settings").update({ ...s, updated_by: user?.id ?? null, updated_at: new Date().toISOString() }).eq("kind", kind));
}

export interface ReadInvoiceLine { name: string; part_number: string | null; qty: number; unit_cost: number | null }
export interface ReadInvoice extends InvoiceMeta { lines: ReadInvoiceLine[] }

/** Uploads the invoice to private storage and asks the server to read its lines. Nothing is added to stock here. */
export async function uploadAndReadInvoice(kind: PartKind, file: File): Promise<ReadInvoice> {
  const ext = (file.name.split(".").pop() || "").toLowerCase().replace(/[^a-z0-9]/g, "") || "bin";
  const path = `${kind}/${new Date().toISOString().slice(0, 10)}/${crypto.randomUUID()}.${ext}`;
  const up = await supabase.storage.from("parts-invoices").upload(path, file, { contentType: file.type, upsert: false });
  if (up.error) throw new Error(`The invoice didn't upload — ${up.error.message}`);
  const { data, error } = await supabase.functions.invoke("parts-invoice-read", { body: { kind, path } });
  if (error) {
    let msg = error.message;
    if (error instanceof FunctionsHttpError) { try { msg = (await error.context.json())?.error || msg; } catch { /* keep */ } }
    throw new Error(msg);
  }
  return { ...(data as ReadInvoice), file_path: path };
}

export async function openInvoiceFile(path: string) {
  const { data, error } = await supabase.storage.from("parts-invoices").createSignedUrl(path, 300);
  if (error || !data?.signedUrl) throw new Error("The invoice file didn't open.");
  window.open(data.signedUrl, "_blank", "noopener");
}
