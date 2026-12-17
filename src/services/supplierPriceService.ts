import { supabase } from "@/integrations/supabase/client";
import type { PartKind } from "@/lib/partsInventory";
import type { ColumnMap, PriceListRow, SupplierPart } from "@/lib/supplierPricing";

const db = supabase as any;
const must = (r: { data: any; error: any }): any => { if (r.error) throw new Error(r.error.message); return r.data; };

export interface PartsSupplier {
  id: string; kind: PartKind; name: string; account_code: string | null;
  trade_includes_vat: boolean; srp_includes_vat: boolean; column_map: ColumnMap | null; price_column_map: ColumnMap | null; image_base_url: string | null;
  last_import_at: string | null; last_import_file: string | null; last_import_rows: number | null;
}
export const suppliersKey = (kind: PartKind) => ["parts-suppliers", kind] as const;

export async function listSuppliers(kind: PartKind): Promise<PartsSupplier[]> {
  return must(await db.from("parts_suppliers").select("*").eq("kind", kind).is("archived_at", null).order("name")) ?? [];
}
export type SupplierDetails = Pick<PartsSupplier, "name" | "account_code" | "trade_includes_vat" | "srp_includes_vat" | "image_base_url">;
export async function saveSupplier(kind: PartKind, id: string | null, details: SupplierDetails): Promise<PartsSupplier> {
  const q = id ? db.from("parts_suppliers").update(details).eq("id", id) : db.from("parts_suppliers").insert({ ...details, kind });
  const r = await q.select("*").single();
  if (r.error?.code === "23505") throw new Error("There is already a supplier with that name.");
  return must(r);
}
export async function archiveSupplier(id: string) {
  must(await db.from("parts_suppliers").update({ archived_at: new Date().toISOString() }).eq("id", id));
}

export type SupplierSort = "name_asc" | "name_desc" | "trade_asc" | "trade_desc" | "retail_asc" | "retail_desc" | "code_asc" | "code_desc";
export type SupplierStockFilter = "in" | "out";
export interface SupplierSearch {
  query: string; kind?: PartKind; supplierId?: string | null; limit?: number; offset?: number;
  includeDelisted?: boolean; brand?: string | null; category?: string | null; stock?: SupplierStockFilter | null; sort?: SupplierSort;
}
/** Pass the query's signal so a search the user has typed past is dropped instead of queueing behind the next one. */
export async function searchSupplierParts(s: SupplierSearch, signal?: AbortSignal): Promise<{ rows: SupplierPart[]; total: number; fuzzy: boolean }> {
  const call = db.rpc("parts_supplier_search", {
    p_query: s.query, p_kind: s.kind ?? "bike", p_supplier: s.supplierId ?? null, p_limit: s.limit ?? 25, p_offset: s.offset ?? 0,
    p_include_delisted: !!s.includeDelisted,
    p_brand: s.brand || null, p_category: s.category || null, p_stock: s.stock || null, p_sort: s.sort ?? "name_asc",
  });
  const data = must(await (signal ? call.abortSignal(signal) : call)) ?? [];
  return {
    total: Number(data[0]?.total_count ?? 0),
    // nothing matched exactly: these are the closest names instead
    fuzzy: !!data[0]?.fuzzy,
    rows: data.map((r: any) => ({ ...r, trade_price: Number(r.trade_price), srp: r.srp == null ? null : Number(r.srp) })),
  };
}

export interface SupplierFilterOptions { brands: string[]; categories: string[] }
export async function listSupplierFilters(opts: { kind?: PartKind; supplierId?: string | null; includeDelisted?: boolean }): Promise<SupplierFilterOptions> {
  const data = must(await db.rpc("parts_supplier_filters", {
    p_kind: opts.kind ?? "bike", p_supplier: opts.supplierId ?? null, p_include_delisted: !!opts.includeDelisted,
  }));
  return { brands: data?.brands ?? [], categories: data?.categories ?? [] };
}

/** Every other column the supplier's file had for one part. Read on demand: descriptions are long. */
export async function getSupplierPartDetails(supplierId: string, productCode: string): Promise<Record<string, string> | null> {
  return must(await db.from("parts_supplier_part_details").select("details").eq("supplier_id", supplierId).eq("product_code", productCode).maybeSingle())?.details ?? null;
}

export interface ImportCounts { staged: number; new: number; changed: number; delisted: number; current: number; expected?: number; price_only?: boolean; matched?: number; unmatched?: number }
const CHUNK = 1000, CHUNK_CHARS = 900_000;
/** Split by count and by size: rows with long descriptions go up in smaller groups. */
export function importChunks<T>(rows: T[]): T[][] {
  const out: T[][] = [];
  let cur: T[] = [], size = 0;
  rows.forEach((r) => {
    const len = JSON.stringify(r).length;
    if (cur.length && (cur.length >= CHUNK || size + len > CHUNK_CHARS)) { out.push(cur); cur = []; size = 0; }
    cur.push(r); size += len;
  });
  if (cur.length) out.push(cur);
  return out;
}
/** Send the file's rows to the holding area. Nothing in the live list changes until finishImport. */
export async function stageImport(supplierId: string, fileName: string, map: ColumnMap, rows: PriceListRow[], onProgress?: (sent: number) => void, priceOnly = false): Promise<{ importId: string; counts: ImportCounts }> {
  const importId: string = must(await db.rpc("parts_supplier_import_start", { p_supplier: supplierId, p_file_name: fileName, p_column_map: map, p_expected_rows: rows.length, p_price_only: priceOnly }));
  try {
    let sent = 0;
    for (const chunk of importChunks(rows)) {
      must(await db.rpc("parts_supplier_import_rows", { p_import: importId, p_rows: chunk }));
      onProgress?.((sent += chunk.length));
    }
    return { importId, counts: must(await db.rpc("parts_supplier_import_preview", { p_import: importId })) };
  } catch (e) {
    await db.rpc("parts_supplier_import_cancel", { p_import: importId });
    throw e;
  }
}
export async function finishImport(importId: string): Promise<ImportCounts> {
  return must(await db.rpc("parts_supplier_import_finish", { p_import: importId }));
}
export async function cancelImport(importId: string) {
  await db.rpc("parts_supplier_import_cancel", { p_import: importId });
}

export interface SupplierImport { id: string; file_name: string | null; source: string; price_only: boolean; row_count: number | null; new_count: number | null; changed_count: number | null; delisted_count: number | null; created_by_name: string | null; finished_at: string | null }
export async function listImports(supplierId: string): Promise<SupplierImport[]> {
  return must(await db.from("parts_supplier_imports").select("*").eq("supplier_id", supplierId).eq("status", "done").order("finished_at", { ascending: false }).limit(20)) ?? [];
}

export interface IssueSupplierPart { issue_id: string; supplier_price_id: string | null; supplier_name: string; product_code: string; part_name: string; qty: number; trade_price: number; srp: number | null; vat_exempt: boolean }
export const issueSupplierPartsKey = (ids: string[]) => ["issue-supplier-parts", [...ids].sort().join(",")] as const;
export async function listIssueSupplierParts(issueIds: string[]): Promise<IssueSupplierPart[]> {
  if (!issueIds.length) return [];
  const rows = must(await db.from("inspection_issue_supplier_parts").select("*").in("issue_id", issueIds)) ?? [];
  return rows.map((r: any) => ({ ...r, qty: Number(r.qty), trade_price: Number(r.trade_price), srp: r.srp == null ? null : Number(r.srp) }));
}
/** Record (or clear, with null) which supplier part a bike issue uses. The database snapshots the trade cost. */
export async function setIssueSupplierPart(issueId: string, priceId: string | null, qty = 1) {
  must(await db.rpc("issue_set_supplier_part", { p_issue: issueId, p_price_id: priceId, p_qty: qty }));
}
