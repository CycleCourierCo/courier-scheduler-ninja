import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { availableQty, gbp } from "@/lib/partsInventory";
import { customerPrice, PRICE_PROBLEM_TEXT, priceProblem, stockLabel, tradeIncVat, type SupplierPart } from "@/lib/supplierPricing";
import { PartPicture } from "@/components/parts/SupplierPartDetails";
import { listParts, partsKey } from "@/services/partsInventoryService";
import { issueSupplierPartsKey, listIssueSupplierParts, listSuppliers, searchSupplierParts, suppliersKey } from "@/services/supplierPriceService";

/** A supplier part chosen on an issue form. unitPrice is null when the price must be set by hand. */
export interface SupplierChoice {
  priceId: string; qty: number; name: string; code: string; supplierName: string;
  tradeIncVat?: number; unitPrice: number | null; manualPriceRequired?: boolean;
}
export const supplierChoiceFrom = (p: SupplierPart, qty = 1): SupplierChoice => ({
  priceId: p.id, qty, name: p.name, code: p.product_code, supplierName: p.supplier_name, tradeIncVat: tradeIncVat(p, p), unitPrice: customerPrice(p, p), manualPriceRequired: customerPrice(p, p) == null,
});

interface Props {
  idPrefix: string;
  /** When editing a saved issue: its saved supplier part is shown until the form changes it. */
  issueId?: string;
  /** undefined = not touched on this form, null = cleared. */
  value: SupplierChoice | null | undefined;
  onChange: (choice: SupplierChoice | null) => void;
  /** The form asks separately whether the part is in stock, so the wording doesn't say "order". */
  neutral?: boolean;
}

/** Find a part in the supplier price lists (parts we don't stock). Shows nothing until a price list has been uploaded. */
export function SupplierPartSearch({ idPrefix, issueId, value, onChange, neutral }: Props) {
  const suppliers = useQuery({ queryKey: suppliersKey("bike"), queryFn: () => listSuppliers("bike"), staleTime: 5 * 60_000 });
  const stock = useQuery({ queryKey: partsKey("bike"), queryFn: () => listParts("bike"), staleTime: 60_000 });
  const saved = useQuery({ queryKey: issueSupplierPartsKey(issueId ? [issueId] : []), queryFn: () => listIssueSupplierParts([issueId as string]), enabled: !!issueId });
  const [text, setText] = useState("");
  const [query, setQuery] = useState("");
  useEffect(() => { const t = setTimeout(() => setQuery(text.trim()), 450); return () => clearTimeout(t); }, [text]);
  const results = useQuery({
    queryKey: ["parts-supplier-search", "bike", query], queryFn: ({ signal }) => searchSupplierParts({ query, limit: 8 }, signal),
    enabled: query.length >= 2, staleTime: 60_000,
  });

  const hasLists = (suppliers.data ?? []).some((s) => s.last_import_at);
  const savedRow = saved.data?.[0];
  const chosen: SupplierChoice | null = value !== undefined ? value
    : savedRow?.supplier_price_id ? { priceId: savedRow.supplier_price_id, qty: savedRow.qty, name: savedRow.part_name, code: savedRow.product_code, supplierName: savedRow.supplier_name, unitPrice: null }
    : null;
  if (!hasLists && !chosen) return null;
  const inStock = (code: string) => (stock.data ?? []).some((i) => i.part_number && i.part_number.trim().toLowerCase() === code.toLowerCase() && availableQty(i) >= 1);

  return (
    <div className="rounded-md border border-dashed border-border p-2 space-y-2">
      {chosen ? (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_6rem_auto] sm:items-end">
          <div className="min-w-0 text-sm">
            <p className="text-xs text-muted-foreground">{neutral ? "Part from the price lists" : "Order from supplier"}</p>
            <p className="font-medium break-words">{chosen.name}</p>
            <p className="text-xs text-muted-foreground">
              {chosen.code} · {chosen.supplierName}
              {chosen.tradeIncVat != null && <> · costs you {gbp(chosen.tradeIncVat)} each</>}
              {value != null && (chosen.unitPrice != null ? <> · customer {gbp(chosen.unitPrice)} each</> : <> · set the price by hand</>)}
            </p>
          </div>
          <div>
            <Label htmlFor={`${idPrefix}-sup-qty`} className="text-xs">How many</Label>
            <Input id={`${idPrefix}-sup-qty`} className="text-sm" type="number" inputMode="numeric" min={1} max={99} step={1} value={chosen.qty}
              onChange={(e) => onChange({ ...chosen, qty: Math.max(1, Math.min(99, Math.floor(Number(e.target.value) || 1))) })} />
          </div>
          <Button type="button" variant="outline" size="sm" onClick={() => onChange(null)}><X className="mr-1 h-4 w-4" />Remove</Button>
        </div>
      ) : (
        <div className="space-y-1">
          <Label htmlFor={`${idPrefix}-sup`} className="text-xs">{neutral ? "Find the part" : "Order from supplier (not in stock)"}</Label>
          <div className="relative">
            <Input id={`${idPrefix}-sup`} className="text-sm" type="search" autoComplete="off" placeholder="Search name, code, brand, description…"
              value={text} onChange={(e) => setText(e.target.value)} aria-describedby={`${idPrefix}-sup-status`} />
            {results.isFetching && <Loader2 className="absolute right-8 top-2.5 h-4 w-4 animate-spin text-muted-foreground" aria-hidden />}
          </div>
          <p id={`${idPrefix}-sup-status`} role="status" className="text-xs text-muted-foreground">
            {query.length < 2 ? "Type at least 2 letters. The price is set for you: halfway between trade and retail."
              : results.isError ? "Supplier parts didn't load. Keep typing to try again."
              : results.data ? (results.data.total === 0 ? `No supplier parts match "${query}".` : `${results.data.total.toLocaleString("en-GB")} found${results.data.total > 8 ? " — showing the first 8, add a word to narrow it" : ""}.`)
              : "Searching…"}
          </p>
          {query.length >= 2 && !!results.data?.rows.length && (
            <ul className="max-h-72 divide-y divide-border overflow-y-auto rounded-md border border-border bg-background">
              {results.data.rows.map((p) => {
                const price = customerPrice(p, p), problem = priceProblem(p, p);
                return (
                  <li key={p.id}>
                    <button type="button" className="flex w-full items-start gap-2 px-2 py-2 text-left text-sm hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
                      onClick={() => { onChange(supplierChoiceFrom(p)); setText(""); }}>
                      <PartPicture url={p.image_url} alt="" className="h-10 w-10" />
                      <span className="min-w-0">
                      <span className="block font-medium break-words">{p.name}</span>
                      <span className="block text-xs text-muted-foreground">
                        {p.product_code} · {p.supplier_name}{p.brand ? ` · ${p.brand}` : ""} · {price != null ? <span className="font-semibold text-foreground">{gbp(price)}</span> : PRICE_PROBLEM_TEXT[problem!]}
                        {stockLabel(p.stock) && <> · {stockLabel(p.stock)!.text}</>}
                        {inStock(p.product_code) && <span className="font-semibold text-status-done"> · {neutral ? "You have this in stock" : "You have this in stock — use stock above"}</span>}
                      </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

/** One line on an issue card saying which supplier part it uses. Issues of one bike share a single lookup. */
export function IssueSupplierNote({ issueId, issueIds, inStock }: { issueId: string; issueIds: string[]; inStock?: boolean }) {
  const q = useQuery({ queryKey: issueSupplierPartsKey(issueIds), queryFn: () => listIssueSupplierParts(issueIds), staleTime: 5 * 60_000, enabled: issueIds.length > 0 });
  const row = q.data?.find((r) => r.issue_id === issueId);
  if (!row) return null;
  return <p>{inStock ? "Supplier" : "Order from"} {row.supplier_name}: {row.qty > 1 ? `${row.qty} × ` : ""}{row.product_code} · trade {gbp(row.trade_price)} each</p>;
}
