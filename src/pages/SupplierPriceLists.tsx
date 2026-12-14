import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, Pencil, Plus, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import Layout from "@/components/Layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { RefreshMask, RowActionsMenu, TableEmptyRow, TableError, TableSkeleton } from "@/components/ui/table-states";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useAuth } from "@/contexts/AuthContext";
import { getRoles } from "@/lib/roles";
import { canManageParts, gbp } from "@/lib/partsInventory";
import { customerPrice, PRICE_PROBLEM_TEXT, priceProblem, stockLabel, tradeIncVat, type SupplierPart } from "@/lib/supplierPricing";
import { archiveSupplier, listImports, listSuppliers, searchSupplierParts, suppliersKey, type PartsSupplier } from "@/services/supplierPriceService";
import { SupplierDialog, UploadPriceListDialog } from "@/components/parts/SupplierDialogs";
import { PartPicture, SupplierPartDetailsDialog } from "@/components/parts/SupplierPartDetails";

const KIND = "bike" as const;
const PAGE = 50;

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
  const delisted = params.get("old") === "1";
  const [text, setText] = useState(search);
  useEffect(() => {
    const t = setTimeout(() => { if (text.trim() !== search) setParam({ q: text.trim() || null, p: null }); }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  const partsQ = useQuery({
    queryKey: ["parts-supplier-list", supplier?.id ?? "all", search, page, delisted],
    queryFn: () => searchSupplierParts({ query: search, supplierId: supplier?.id ?? null, limit: PAGE, offset: (page - 1) * PAGE, includeDelisted: delisted }),
    enabled: suppliers.length > 0, placeholderData: keepPreviousData,
  });
  const total = partsQ.data?.total ?? 0, pages = Math.max(1, Math.ceil(total / PAGE));
  const historyQ = useQuery({ queryKey: ["supplier-imports", supplier?.id], queryFn: () => listImports(supplier!.id), enabled: !!supplier });

  const [dialog, setDialog] = useState<{ type: "supplier" | "upload" | "remove"; supplier: PartsSupplier | null } | null>(null);
  const [removing, setRemoving] = useState(false);
  const [viewing, setViewing] = useState<SupplierPart | null>(null);
  const refresh = () => { qc.invalidateQueries({ queryKey: suppliersKey(KIND) }); qc.invalidateQueries({ queryKey: ["parts-supplier-list"] }); qc.invalidateQueries({ queryKey: ["parts-supplier-search"] }); qc.invalidateQueries({ queryKey: ["supplier-imports"] }); };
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
                <Button variant={isAll ? "default" : "outline"} size="sm" aria-pressed={isAll} onClick={() => setParam({ s: null, p: null })}>
                  All suppliers{allCount > 0 ? ` (${allCount.toLocaleString("en-GB")})` : ""}
                </Button>
                {suppliers.map((s) => {
                  const active = supplier?.id === s.id;
                  return (
                    <Button key={s.id} variant={active ? "default" : "outline"} size="sm" aria-pressed={active} onClick={() => setParam({ s: s.id, p: null })}>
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

              <div className="flex flex-wrap items-center gap-2">
                <Input className="max-w-sm" type="search" placeholder="Search name, code, brand, description…" aria-label="Search supplier parts" value={text} onChange={(e) => setText(e.target.value)} />
                <Button variant={delisted ? "default" : "outline"} aria-pressed={delisted} onClick={() => setParam({ old: delisted ? null : "1", p: null })}>Include no longer listed</Button>
                {partsQ.data && <p className="text-sm text-muted-foreground" role="status">{total.toLocaleString("en-GB")} parts</p>}
              </div>

              {partsQ.isLoading ? <TableSkeleton columns={isAll ? 5 : 4} rows={10} lines={2} label="Loading supplier parts" />
                : partsQ.isError ? <TableError message="Supplier parts didn't load." onRetry={() => partsQ.refetch()} retrying={partsQ.isFetching} />
                : (
                  <RefreshMask active={partsQ.isFetching}>
                    <div className="rounded-md border border-border">
                      <Table className="table-stack">
                        <TableHeader><TableRow>
                          <TableHead>Part</TableHead>{isAll && <TableHead>Supplier</TableHead>}<TableHead className="text-right">Trade</TableHead><TableHead className="text-right">Retail</TableHead><TableHead className="text-right">Customer price</TableHead>
                        </TableRow></TableHeader>
                        <TableBody>
                          {(partsQ.data?.rows.length ?? 0) === 0 ? (
                            <TableEmptyRow colSpan={isAll ? 5 : 4}>{supplier && !supplier.last_import_at ? "No price list uploaded for this supplier yet." : search ? `No parts match "${search}".` : isAll ? "No supplier parts uploaded yet. Pick a supplier above to upload their price list." : "This price list is empty."}</TableEmptyRow>
                          ) : partsQ.data!.rows.map((p) => {
                            const price = customerPrice(p, p), problem = priceProblem(p, p), stock = stockLabel(p.stock);
                            return (
                              <TableRow key={p.id}>
                                <TableCell>
                                  <div className="flex items-start gap-3">
                                    <PartPicture url={p.image_url} alt="" className="h-12 w-12" />
                                    <div className="min-w-0">
                                      <button type="button" className="block text-left font-medium break-words hover:underline focus-visible:underline focus-visible:outline-none" onClick={() => setViewing(p)}>{p.name}</button>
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

              {pages > 1 && (
                <nav aria-label="Pages" className="flex items-center justify-between gap-2">
                  <Button variant="outline" disabled={page <= 1} onClick={() => setParam({ p: page > 2 ? String(page - 1) : null })}>Previous</Button>
                  <p className="text-sm text-muted-foreground">Page {page} of {pages.toLocaleString("en-GB")}</p>
                  <Button variant="outline" disabled={page >= pages} onClick={() => setParam({ p: String(page + 1) })}>Next</Button>
                </nav>
              )}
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
