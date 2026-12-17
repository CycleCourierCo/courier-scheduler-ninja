import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Pencil, Plus, Trash2, Upload, X } from "lucide-react";
import { toast } from "sonner";
import Layout from "@/components/Layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { RefreshMask, RowActionsMenu, TableEmptyRow, TableError, TableSkeleton } from "@/components/ui/table-states";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useAuth } from "@/contexts/AuthContext";
import { getRoles } from "@/lib/roles";
import { canManageParts, gbp } from "@/lib/partsInventory";
import { customerPrice, PRICE_PROBLEM_TEXT, priceProblem, stockLabel, tradeIncVat, type SupplierPart } from "@/lib/supplierPricing";
import { archiveSupplier, listImports, listSupplierFilters, listSuppliers, searchSupplierParts, suppliersKey, type PartsSupplier, type SupplierSort, type SupplierStockFilter } from "@/services/supplierPriceService";
import { SupplierDialog, UploadPriceListDialog } from "@/components/parts/SupplierDialogs";
import { PartPicture, SupplierPartDetailsDialog } from "@/components/parts/SupplierPartDetails";
import { Highlight } from "@/components/parts/SupplierPartSearch";

const KIND = "bike" as const;
const PAGE_SIZES = [25, 50, 100] as const;
const SORT_OPTIONS: { value: SupplierSort; label: string }[] = [
  { value: "name_asc", label: "Name (A–Z)" },
  { value: "name_desc", label: "Name (Z–A)" },
  { value: "trade_asc", label: "Trade price (low–high)" },
  { value: "trade_desc", label: "Trade price (high–low)" },
  { value: "retail_asc", label: "Retail price (low–high)" },
  { value: "retail_desc", label: "Retail price (high–low)" },
  { value: "code_asc", label: "Part code (A–Z)" },
  { value: "code_desc", label: "Part code (Z–A)" },
];
const ALL_VALUE = "__all__";

function pageWindow(current: number, total: number): (number | "…")[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const out: (number | "…")[] = [1];
  const start = Math.max(2, current - 1), end = Math.min(total - 1, current + 1);
  if (start > 2) out.push("…");
  for (let i = start; i <= end; i++) out.push(i);
  if (end < total - 1) out.push("…");
  out.push(total);
  return out;
}

export default function SupplierPriceLists() {
  const { userProfile } = useAuth();
  const canManage = canManageParts(getRoles(userProfile) as string[], KIND);
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const setParam = (patch: Record<string, string | null>) => setParams((p) => {
    const n = new URLSearchParams(p);
    Object.entries(patch).forEach(([k, v]) => (v ? n.set(k, v) : n.delete(k)));
    return n;
  }, { replace: true });

  const suppliersQ = useQuery({ queryKey: suppliersKey(KIND), queryFn: () => listSuppliers(KIND) });
  const suppliers = suppliersQ.data ?? [];
  const selectedId = params.get("s");
  const supplier = selectedId ? suppliers.find((s) => s.id === selectedId) ?? null : null;
  const isAll = !supplier;
  const allCount = suppliers.reduce((sum, s) => sum + (s.last_import_rows ?? 0), 0);
  const search = params.get("q") ?? "";
  const page = Math.max(1, Number(params.get("p")) || 1);
  const rawPs = Number(params.get("ps"));
  const pageSize = PAGE_SIZES.includes(rawPs as (typeof PAGE_SIZES)[number]) ? rawPs : 50;
  const delisted = params.get("old") === "1";
  const brand = params.get("b") ?? "";
  const category = params.get("cat") ?? "";
  const stockFilter = (params.get("st") === "in" || params.get("st") === "out" ? params.get("st") : null) as SupplierStockFilter | null;
  const rawSort = params.get("sort") as SupplierSort | null;
  const sort: SupplierSort = SORT_OPTIONS.some((o) => o.value === rawSort) ? rawSort! : "name_asc";
  const hasFilters = !!(search || brand || category || stockFilter || delisted);
  const [text, setText] = useState(search);
  useEffect(() => { setText(search); }, [search]);
  useEffect(() => {
    const t = setTimeout(() => { if (text.trim() !== search) setParam({ q: text.trim() || null, p: null }); }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  const filtersQ = useQuery({
    queryKey: ["parts-supplier-filters", supplier?.id ?? "all", delisted],
    queryFn: () => listSupplierFilters({ kind: KIND, supplierId: supplier?.id ?? null, includeDelisted: delisted }),
    enabled: suppliers.length > 0, staleTime: 60_000,
  });
  const brands = filtersQ.data?.brands ?? [];
  const categories = filtersQ.data?.categories ?? [];

  const partsQ = useQuery({
    queryKey: ["parts-supplier-list", supplier?.id ?? "all", search, page, pageSize, delisted, brand, category, stockFilter, sort],
    queryFn: ({ signal }) => searchSupplierParts({
      query: search, supplierId: supplier?.id ?? null, limit: pageSize, offset: (page - 1) * pageSize,
      includeDelisted: delisted, brand: brand || null, category: category || null, stock: stockFilter, sort,
    }, signal),
    enabled: suppliers.length > 0, placeholderData: keepPreviousData,
  });
  // nothing matched exactly: the closest names are shown instead, as one short list
  const closest = !!partsQ.data?.fuzzy;
  const total = closest ? partsQ.data!.rows.length : partsQ.data?.total ?? 0, pages = Math.max(1, Math.ceil(total / pageSize));
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  const historyQ = useQuery({ queryKey: ["supplier-imports", supplier?.id], queryFn: () => listImports(supplier!.id), enabled: !!supplier });

  const toggleSort = (asc: SupplierSort, desc: SupplierSort) => setParam({ sort: sort === asc ? desc : asc, p: null });
  const sortIcon = (asc: SupplierSort, desc: SupplierSort) =>
    sort === asc ? <ArrowUp className="ml-1 inline h-3.5 w-3.5" /> : sort === desc ? <ArrowDown className="ml-1 inline h-3.5 w-3.5" /> : <ArrowUpDown className="ml-1 inline h-3.5 w-3.5 opacity-40" />;
  const clearFilters = () => { setText(""); setParam({ q: null, b: null, cat: null, st: null, old: null, p: null }); };
  const goToPage = (n: number) => setParam({ p: n <= 1 ? null : String(Math.min(pages, n)) });

  const [dialog, setDialog] = useState<{ type: "supplier" | "upload" | "remove"; supplier: PartsSupplier | null } | null>(null);
  const [removing, setRemoving] = useState(false);
  const [viewing, setViewing] = useState<SupplierPart | null>(null);
  const refresh = () => { qc.invalidateQueries({ queryKey: suppliersKey(KIND) }); qc.invalidateQueries({ queryKey: ["parts-supplier-list"] }); qc.invalidateQueries({ queryKey: ["parts-supplier-filters"] }); qc.invalidateQueries({ queryKey: ["parts-supplier-search"] }); qc.invalidateQueries({ queryKey: ["supplier-imports"] }); };
  const remove = async () => {
    if (!dialog?.supplier) return;
    setRemoving(true);
    try { await archiveSupplier(dialog.supplier.id); toast.success(`${dialog.supplier.name} removed`); setDialog(null); setParam({ s: null, p: null }); refresh(); }
    catch (e) { toast.error((e as Error).message); } finally { setRemoving(false); }
  };
  const when = (d: string) => new Date(d).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });

  return (
    <Layout>
      <div className="container mx-auto max-w-5xl space-y-4 px-4 py-6">
        <Link to="/parts-stock" className="inline-flex items-center text-sm text-muted-foreground hover:underline"><ChevronLeft className="h-4 w-4" /> Bike parts stock</Link>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold">Supplier price lists</h1>
            <p className="text-sm text-muted-foreground">Parts you don't stock. Find one on a bike issue and the customer price is set halfway between your trade price and the retail price. Press a part's name to see its pictures and everything the supplier's file says about it.</p>
          </div>
          {canManage && <Button onClick={() => setDialog({ type: "supplier", supplier: null })}><Plus className="mr-1 h-4 w-4" />Add supplier</Button>}
        </div>

        {suppliersQ.isLoading ? <TableSkeleton columns={4} rows={8} lines={2} label="Loading suppliers" />
          : suppliersQ.isError ? <TableError message="Suppliers didn't load." onRetry={() => suppliersQ.refetch()} retrying={suppliersQ.isFetching} />
          : suppliers.length === 0 ? (
            <Card className="p-6 text-sm text-muted-foreground">{canManage ? "No suppliers yet. Add a supplier, then upload the price list they send you." : "No supplier price lists have been added yet."}</Card>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter by supplier">
                <Button variant={isAll ? "default" : "outline"} size="sm" aria-pressed={isAll} onClick={() => setParam({ s: null, b: null, cat: null, p: null })}>
                  All suppliers{allCount > 0 ? ` (${allCount.toLocaleString("en-GB")})` : ""}
                </Button>
                {suppliers.map((s) => {
                  const active = supplier?.id === s.id;
                  return (
                    <Button key={s.id} variant={active ? "default" : "outline"} size="sm" aria-pressed={active} onClick={() => setParam({ s: s.id, b: null, cat: null, p: null })}>
                      {s.name}{s.last_import_rows != null ? ` (${s.last_import_rows.toLocaleString("en-GB")})` : ""}
                    </Button>
                  );
                })}
              </div>

              {supplier && (
                <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div className="min-w-0">
                    <h2 className="font-semibold">{supplier.name}{supplier.account_code ? ` (${supplier.account_code})` : ""}</h2>
                    <p className="text-sm text-muted-foreground">
                      {supplier.last_import_at ? `Updated ${when(supplier.last_import_at)} from ${supplier.last_import_file ?? "a file"} · ${(supplier.last_import_rows ?? 0).toLocaleString("en-GB")} parts` : "No price list uploaded yet."}
                    </p>
                  </div>
                  {canManage && (
                    <div className="flex items-center gap-2">
                      <Button onClick={() => setDialog({ type: "upload", supplier })}><Upload className="mr-1 h-4 w-4" />Upload price list</Button>
                      <RowActionsMenu recordName={supplier.name} actions={[
                        { label: "Edit supplier", icon: Pencil, onSelect: () => setDialog({ type: "supplier", supplier }) },
                        { label: "Remove supplier", icon: Trash2, destructive: true, onSelect: () => setDialog({ type: "remove", supplier }) },
                      ]} />
                    </div>
                  )}
                </Card>
              )}

              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Input className="min-w-[220px] flex-1 sm:max-w-xs" type="search" placeholder="Search name, code, brand, description…" aria-label="Search supplier parts" value={text} onChange={(e) => setText(e.target.value)} />
                  <Select value={brand || ALL_VALUE} onValueChange={(v) => setParam({ b: v === ALL_VALUE ? null : v, p: null })}>
                    <SelectTrigger className="w-[165px]" aria-label="Filter by brand"><SelectValue placeholder="All brands" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value={ALL_VALUE}>All brands</SelectItem>
                      {brands.map((b) => <SelectItem key={b} value={b}>{b}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <Select value={category || ALL_VALUE} onValueChange={(v) => setParam({ cat: v === ALL_VALUE ? null : v, p: null })}>
                    <SelectTrigger className="w-[180px]" aria-label="Filter by category"><SelectValue placeholder="All categories" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value={ALL_VALUE}>All categories</SelectItem>
                      {categories.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <Select value={stockFilter ?? ALL_VALUE} onValueChange={(v) => setParam({ st: v === ALL_VALUE ? null : v, p: null })}>
                    <SelectTrigger className="w-[140px]" aria-label="Filter by stock"><SelectValue placeholder="All stock" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value={ALL_VALUE}>All stock</SelectItem>
                      <SelectItem value="in">In stock</SelectItem>
                      <SelectItem value="out">Out of stock</SelectItem>
                    </SelectContent>
                  </Select>
                  <Select value={sort} onValueChange={(v) => setParam({ sort: v === "name_asc" ? null : v, p: null })}>
                    <SelectTrigger className="w-[190px]" aria-label="Sort parts"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {SORT_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Button size="sm" variant={delisted ? "default" : "outline"} aria-pressed={delisted} onClick={() => setParam({ old: delisted ? null : "1", p: null })}>Include no longer listed</Button>
                    {hasFilters && <Button size="sm" variant="ghost" onClick={clearFilters}><X className="mr-1 h-3.5 w-3.5" />Clear filters</Button>}
                  </div>
                  {partsQ.data && <p className="text-sm text-muted-foreground" role="status">{total === 0 ? "0 parts" : closest ? `No exact match for "${search}". These are the ${total} closest parts.` : `Showing ${from.toLocaleString("en-GB")}–${to.toLocaleString("en-GB")} of ${total.toLocaleString("en-GB")} parts`}</p>}
                </div>
              </div>

              {partsQ.isLoading ? <TableSkeleton columns={isAll ? 5 : 4} rows={10} lines={2} label="Loading supplier parts" />
                : partsQ.isError ? <TableError message="Supplier parts didn't load." onRetry={() => partsQ.refetch()} retrying={partsQ.isFetching} />
                : (
                  <RefreshMask active={partsQ.isFetching}>
                    <div className="rounded-md border border-border">
                      <Table className="table-stack">
                        <TableHeader><TableRow>
                          <TableHead><button type="button" className="inline-flex items-center hover:text-foreground" onClick={() => toggleSort("name_asc", "name_desc")}>Part{sortIcon("name_asc", "name_desc")}</button></TableHead>
                          {isAll && <TableHead>Supplier</TableHead>}
                          <TableHead className="text-right"><button type="button" className="inline-flex items-center justify-end hover:text-foreground" onClick={() => toggleSort("trade_asc", "trade_desc")}>Trade{sortIcon("trade_asc", "trade_desc")}</button></TableHead>
                          <TableHead className="text-right"><button type="button" className="inline-flex items-center justify-end hover:text-foreground" onClick={() => toggleSort("retail_asc", "retail_desc")}>Retail{sortIcon("retail_asc", "retail_desc")}</button></TableHead>
                          <TableHead className="text-right">Customer price</TableHead>
                        </TableRow></TableHeader>
                        <TableBody>
                          {(partsQ.data?.rows.length ?? 0) === 0 ? (
                            <TableEmptyRow colSpan={isAll ? 5 : 4}>{supplier && !supplier.last_import_at ? "No price list uploaded for this supplier yet." : hasFilters ? "No parts match the current filters." : isAll ? "No supplier parts uploaded yet. Pick a supplier above to upload their price list." : "This price list is empty."}</TableEmptyRow>
                          ) : partsQ.data!.rows.map((p) => {
                            const price = customerPrice(p, p), problem = priceProblem(p, p), stock = stockLabel(p.stock);
                            return (
                              <TableRow key={p.id}>
                                <TableCell>
                                  <div className="flex items-start gap-3">
                                    <PartPicture url={p.image_url} alt="" className="h-12 w-12" />
                                    <div className="min-w-0">
                                      <button type="button" className="block text-left font-medium break-words hover:underline focus-visible:underline focus-visible:outline-none" onClick={() => setViewing(p)}><Highlight text={p.name} query={search} /></button>
                                      <span className="block text-xs text-muted-foreground">{[p.product_code, p.brand, p.category, p.barcode, p.vat_exempt && "No VAT", p.price_breaks?.length && `${p.price_breaks[0].qty}+ at ${gbp(p.price_breaks[0].price)}`, stock && !stock.out && stock.text].filter(Boolean).join(" · ")}</span>
                                      {p.delisted_at && <Badge variant="secondary" className="mt-1 mr-1">No longer listed</Badge>}
                                      {stock?.out && <Badge variant="outline" className="mt-1">{stock.text}</Badge>}
                                    </div>
                                  </div>
                                </TableCell>
                                {isAll && <TableCell data-label="Supplier" className="text-sm text-muted-foreground">{p.supplier_name}</TableCell>}
                                <TableCell data-label="Trade" className="text-right tabular-nums">{gbp(p.trade_price)}
                                  {!p.vat_exempt && !p.trade_includes_vat && <span className="block text-xs text-muted-foreground">{gbp(tradeIncVat(p, p))} with VAT</span>}</TableCell>
                                <TableCell data-label="Retail" className="text-right tabular-nums">{gbp(p.srp)}</TableCell>
                                <TableCell data-label="Customer price" className="text-right tabular-nums">
                                  {price != null ? <span className="font-semibold">{gbp(price)}</span> : <Badge variant="outline">{PRICE_PROBLEM_TEXT[problem!]}</Badge>}
                                </TableCell>
                              </TableRow>
                            );
                          })}
                        </TableBody>
                      </Table>
                    </div>
                  </RefreshMask>
                )}

              {total > 0 && !closest && (
                <nav aria-label="Pagination" className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <span>Rows per page</span>
                    <Select value={String(pageSize)} onValueChange={(v) => setParam({ ps: v === "50" ? null : v, p: null })}>
                      <SelectTrigger className="h-8 w-[76px]" aria-label="Rows per page"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {PAGE_SIZES.map((n) => <SelectItem key={n} value={String(n)}>{n}</SelectItem>)}
                      </SelectContent>
                    </Select>
                    <span className="hidden sm:inline">Page {page.toLocaleString("en-GB")} of {pages.toLocaleString("en-GB")}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1">
                    <Button variant="outline" size="sm" className="h-8 px-2" aria-label="First page" disabled={page <= 1} onClick={() => goToPage(1)}><ChevronsLeft className="h-4 w-4" /></Button>
                    <Button variant="outline" size="sm" className="h-8 px-2" aria-label="Previous page" disabled={page <= 1} onClick={() => goToPage(page - 1)}><ChevronLeft className="h-4 w-4" /></Button>
                    {pageWindow(page, pages).map((item, idx) =>
                      item === "…" ? <span key={`e-${idx}`} className="px-1.5 text-sm text-muted-foreground">…</span> : (
                        <Button key={item} variant={item === page ? "default" : "outline"} size="sm" className="h-8 min-w-8 px-2" aria-current={item === page ? "page" : undefined} onClick={() => goToPage(item)}>
                          {item.toLocaleString("en-GB")}
                        </Button>
                      )
                    )}
                    <Button variant="outline" size="sm" className="h-8 px-2" aria-label="Next page" disabled={page >= pages} onClick={() => goToPage(page + 1)}><ChevronRight className="h-4 w-4" /></Button>
                    <Button variant="outline" size="sm" className="h-8 px-2" aria-label="Last page" disabled={page >= pages} onClick={() => goToPage(pages)}><ChevronsRight className="h-4 w-4" /></Button>
                  </div>
                </nav>
              )}

              {supplier && (
                <details className="rounded-md border border-border p-3 text-sm">
                  <summary className="cursor-pointer font-medium">Upload history</summary>
                  {historyQ.isError ? <TableError message="Upload history didn't load." onRetry={() => historyQ.refetch()} retrying={historyQ.isFetching} />
                    : <ul className="mt-2 divide-y divide-border text-muted-foreground">
                        {historyQ.data?.length ? historyQ.data.map((i) => <li key={i.id} className="py-2">
                          <span className="font-medium text-foreground">{i.file_name}</span>{i.finished_at && ` · ${when(i.finished_at)}`}
                          <span className="block text-xs">{i.price_only
                            ? `Prices only · ${i.row_count?.toLocaleString("en-GB")} parts matched · ${i.changed_count} prices changed`
                            : `${i.row_count?.toLocaleString("en-GB")} parts · ${i.new_count} new · ${i.changed_count} prices changed · ${i.delisted_count} no longer listed`}{i.created_by_name && ` · ${i.created_by_name}`}</span>
                        </li>) : <li className="py-2">No files uploaded yet.</li>}
                      </ul>}
                </details>
              )}
              <Card className="p-4 text-sm text-muted-foreground">
                <h2 className="font-semibold text-foreground">Automatic updates by SFTP</h2>
                <p className="mt-1">Not connected yet. You need SFTP space with a hosting provider for the supplier to send files to. Manual uploads work without it.</p>
              </Card>
            </>
          )}
      </div>

      <SupplierDialog kind={KIND} supplier={dialog?.type === "supplier" ? dialog.supplier : null} open={dialog?.type === "supplier"} onOpenChange={(o) => !o && setDialog(null)}
        onSaved={(s) => { refresh(); setParam({ s: s.id, p: null }); }} />
      <UploadPriceListDialog supplier={dialog?.type === "upload" ? dialog.supplier : null} open={dialog?.type === "upload"} onOpenChange={(o) => !o && setDialog(null)} onSaved={refresh} />
      <SupplierPartDetailsDialog part={viewing} pictureBase={suppliers.find((s) => s.id === viewing?.supplier_id)?.image_base_url} onOpenChange={(o) => !o && setViewing(null)} />
      <AlertDialog open={dialog?.type === "remove"} onOpenChange={(o) => !o && setDialog(null)}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>Remove {dialog?.supplier?.name}?</AlertDialogTitle>
            <AlertDialogDescription>Their parts will no longer come up when searching on a bike issue. Repairs that already used them keep their details.</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel disabled={removing}>Keep supplier</AlertDialogCancel>
            <AlertDialogAction disabled={removing} onClick={(e) => { e.preventDefault(); remove(); }}>Remove {dialog?.supplier?.name}</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Layout>
  );
}
