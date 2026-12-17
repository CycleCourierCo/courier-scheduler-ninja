import { useEffect, useMemo, useState } from "react";
import { useSearchParams, Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, ChevronLeft, FileUp, History, PackagePlus, Pencil, Plus, Scale, ScanBarcode, Trash2 } from "lucide-react";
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
import { availableQty, barrelUsage, canManageParts, formatQty, gbp, isLowStock, PART_KIND_LABEL, type PartItem, type PartKind } from "@/lib/partsInventory";
import { archivePart, listPartMovements, listParts, partsKey } from "@/services/partsInventoryService";
import { BarrelGauge, BARREL_TONE_TEXT } from "./BarrelGauge";
import { barrelLevel } from "@/lib/partsInventory";
import { AdjustDialog, AlertsDialog, HistoryDialog, InvoiceDialog, PartDialog, ReceiveDialog } from "./PartsDialogs";
import { LOW_STOCK_COUNT_KEY } from "./LowStockBadge";
import { ScanStockSheet } from "./ScanStockSheet";

const TONE_CLASS = { ok: "text-status-done", low: "text-status-waiting", critical: "text-status-failed" } as const;

function BarrelCard({ item, canManage, onNew, onHistory }: { item: PartItem; canManage: boolean; onNew: () => void; onHistory: () => void }) {
  const moves = useQuery({ queryKey: ["parts-movements", item.id, "usage"], queryFn: () => listPartMovements(item.id, 500), staleTime: 60_000 });
  const usage = barrelUsage(moves.data ?? [], item.quantity);
  const { tone } = barrelLevel(item);
  const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  return (
    <Card className="flex gap-4 p-4">
      <BarrelGauge item={item} className="h-40 w-[7.5rem] shrink-0" />
      <div className="flex min-w-0 flex-1 flex-col">
        <h3 className="truncate text-base font-semibold">{item.name}</h3>
        <p className="text-2xl font-bold tabular-nums">{formatQty(item.quantity, true)} <span className="text-sm font-normal text-muted-foreground">of {formatQty(item.capacity_litres ?? 0, true)}</span></p>
        <p className={`text-sm font-semibold ${TONE_CLASS[tone]}`}>{BARREL_TONE_TEXT[tone]}</p>
        <dl className="mt-2 space-y-0.5 text-sm text-muted-foreground">
          {usage.averagePerUse != null ? <>
            <div><dt className="inline">Average per service: </dt><dd className="inline font-medium text-foreground">{formatQty(usage.averagePerUse, true)}</dd></div>
            <div><dt className="inline">Services left: </dt><dd className="inline font-medium text-foreground">about {usage.usesLeft}</dd></div>
            {usage.runOutDate && <div><dt className="inline">Runs out around: </dt><dd className="inline font-medium text-foreground">{day(usage.runOutDate)}</dd></div>}
          </> : <div>No usage recorded yet. It will show here once oil is used on a service.</div>}
          {item.unit_cost != null && <div><dt className="inline">Cost per litre: </dt><dd className="inline font-medium text-foreground">{gbp(item.unit_cost)}</dd></div>}
        </dl>
        <div className="mt-auto flex flex-wrap gap-2 pt-3">
          {canManage && <Button size="sm" onClick={onNew}><PackagePlus className="mr-1 h-4 w-4" />New barrel</Button>}
          <Button size="sm" variant="outline" onClick={onHistory}><History className="mr-1 h-4 w-4" />Usage</Button>
        </div>
      </div>
    </Card>
  );
}

export default function PartsInventoryPage({ kind }: { kind: PartKind }) {
  const { userProfile } = useAuth();
  const canManage = canManageParts(getRoles(userProfile) as string[], kind);
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const search = params.get("q") ?? "";
  const lowOnly = params.get("low") === "1";
  const setParam = (k: string, v: string | null) => setParams((p) => { const n = new URLSearchParams(p); if (v) n.set(k, v); else n.delete(k); return n; }, { replace: true });

  const q = useQuery({ queryKey: partsKey(kind), queryFn: () => listParts(kind) });
  const items = q.data ?? [];
  const refresh = () => { qc.invalidateQueries({ queryKey: partsKey(kind) }); qc.invalidateQueries({ queryKey: ["parts-movements"] }); qc.invalidateQueries({ queryKey: LOW_STOCK_COUNT_KEY }); };

  const [dialog, setDialog] = useState<{ type: "part" | "receive" | "adjust" | "history" | "alerts" | "invoice" | "remove" | "scan"; item: PartItem | null } | null>(null);
  const [removing, setRemoving] = useState(false);
  const close = () => setDialog(null);
  const openFor = (type: NonNullable<typeof dialog>["type"], item: PartItem | null = null) => setDialog({ type, item });
  // "Add to stock" on the Analytics parts tab lands here with the part name filled in.
  const [presetName, setPresetName] = useState("");
  const addName = params.get("add");
  useEffect(() => {
    if (!addName || !canManage) return;
    setPresetName(addName.slice(0, 200));
    setDialog({ type: "part", item: null });
    setParam("add", null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addName, canManage]);

  const barrels = items.filter((i) => i.is_bulk);
  const lowCount = items.filter(isLowStock).length;
  const rows = useMemo(() => {
    const s = search.trim().toLowerCase();
    return items.filter((i) => !i.is_bulk || lowOnly || s)
      .filter((i) => !lowOnly || isLowStock(i))
      .filter((i) => !s || [i.name, i.part_number, i.brand, i.supplier, i.location].some((v) => v?.toLowerCase().includes(s)));
  }, [items, search, lowOnly]);
  const cols = kind === "bike" ? 5 : 4;

  const remove = async () => {
    if (!dialog?.item) return;
    setRemoving(true);
    try { await archivePart(dialog.item.id); toast.success(`${dialog.item.name} removed from the stock list`); close(); refresh(); }
    catch (e) { toast.error((e as Error).message); } finally { setRemoving(false); }
  };

  return (
    <Layout>
      <div className="container mx-auto max-w-5xl space-y-4 px-4 py-6">
        {kind === "van" && <Link to="/fleet" className="inline-flex items-center text-sm text-muted-foreground hover:underline"><ChevronLeft className="h-4 w-4" /> Fleet dashboard</Link>}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold">{PART_KIND_LABEL[kind]} stock</h1>
            <p className="text-sm text-muted-foreground">{kind === "bike" ? "Parts on the shelf for bike repairs. Pick one on a bike issue and it comes off stock when the repair is done." : "Parts and fluids for the vans. Use them when logging a service or repair and the cost is added for you."}</p>
          </div>
          {canManage && (
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => openFor("scan")}><ScanBarcode className="mr-1 h-4 w-4" />Scan stock</Button>
              <Button variant="outline" onClick={() => openFor("part")}><Plus className="mr-1 h-4 w-4" />Add part</Button>
              <Button variant="outline" onClick={() => openFor("invoice")}><FileUp className="mr-1 h-4 w-4" />Add from invoice</Button>
              <Button variant="outline" onClick={() => openFor("alerts")}><Bell className="mr-1 h-4 w-4" />Alerts</Button>
              {kind === "bike" && <Button variant="outline" asChild><Link to="/parts-suppliers">Supplier price lists</Link></Button>}
            </div>
          )}
        </div>

        {barrels.length > 0 && !lowOnly && !search && (
          <section aria-label="Barrels" className="grid gap-3 md:grid-cols-2">
            {barrels.map((b) => <BarrelCard key={b.id} item={b} canManage={canManage} onNew={() => openFor("receive", b)} onHistory={() => openFor("history", b)} />)}
          </section>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <Input className="max-w-xs" type="search" placeholder="Search parts" aria-label="Search parts" value={search} onChange={(e) => setParam("q", e.target.value || null)} />
          <Button variant={lowOnly ? "default" : "outline"} aria-pressed={lowOnly} onClick={() => setParam("low", lowOnly ? null : "1")}>
            Low stock{lowCount > 0 && <span className="ml-2 rounded-full bg-destructive px-1.5 text-[11px] font-semibold text-destructive-foreground">{lowCount}</span>}
          </Button>
        </div>

        {q.isLoading ? <TableSkeleton columns={cols} rows={8} lines={2} label="Loading parts" />
          : q.isError ? <TableError message="Parts didn't load." onRetry={() => q.refetch()} retrying={q.isFetching} />
          : (
            <RefreshMask active={q.isFetching}>
              <div className="rounded-md border border-border">
                <Table className="table-stack">
                  <TableHeader><TableRow>
                    <TableHead>Part</TableHead><TableHead className="text-right">In stock</TableHead><TableHead className="text-right">Cost</TableHead>
                    {kind === "bike" && <TableHead className="text-right">Price</TableHead>}<TableHead className="w-10"><span className="sr-only">Actions</span></TableHead>
                  </TableRow></TableHeader>
                  <TableBody>
                    {rows.length === 0 ? (
                      <TableEmptyRow colSpan={cols}>{items.length === 0 ? (canManage ? "No parts in stock yet. Scan a packet, add a part or upload a supplier invoice to start." : "No parts in stock yet.")
                        : lowOnly ? "Nothing is running low." : search ? `No parts match "${search}".` : "Only barrels are in stock — they are shown above."}</TableEmptyRow>
                    ) : rows.map((i) => {
                      const free = availableQty(i), low = isLowStock(i);
                      return (
                        <TableRow key={i.id} className="cursor-pointer" onClick={() => openFor("history", i)}>
                          <TableCell>
                            <span className="block font-medium">{i.name}</span>
                            <span className="block text-xs text-muted-foreground">{[i.part_number, i.brand, i.location && `Shelf ${i.location}`].filter(Boolean).join(" · ")}</span>
                            {low && <Badge variant="destructive" className="mt-1">{free <= 0 ? "Reorder — none free" : `Reorder — ${formatQty(free, i.is_bulk)} left`}</Badge>}
                          </TableCell>
                          <TableCell data-label="In stock" className="text-right tabular-nums">
                            <span className="font-semibold">{formatQty(free, i.is_bulk)}</span>
                            {i.reserved_qty > 0 && <span className="block text-xs text-muted-foreground">+{formatQty(i.reserved_qty)} held for bikes</span>}
                          </TableCell>
                          <TableCell data-label={i.is_bulk ? "Cost per litre" : "Cost"} className="text-right tabular-nums">{gbp(i.unit_cost)}</TableCell>
                          {kind === "bike" && <TableCell data-label="Price" className="text-right tabular-nums">{gbp(i.sell_price)}</TableCell>}
                          <TableCell data-actions onClick={(e) => e.stopPropagation()}>
                            <RowActionsMenu recordName={i.name} actions={[
                              { label: "History", icon: History, onSelect: () => openFor("history", i) },
                              ...(canManage ? [
                                { label: i.is_bulk ? "New barrel" : "Receive stock", icon: PackagePlus, onSelect: () => openFor("receive", i) },
                                { label: "Correct count", icon: Scale, onSelect: () => openFor("adjust", i) },
                                { label: "Edit details", icon: Pencil, onSelect: () => openFor("part", i) },
                                { label: "Remove from list", icon: Trash2, destructive: true, onSelect: () => openFor("remove", i) },
                              ] : []),
                            ]} />
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            </RefreshMask>
          )}
      </div>

      <PartDialog kind={kind} item={dialog?.type === "part" ? dialog.item : null} open={dialog?.type === "part"} onOpenChange={(o) => { if (!o) { close(); setPresetName(""); } }} onSaved={refresh} presetName={presetName} />
      <ReceiveDialog item={dialog?.type === "receive" ? dialog.item : null} open={dialog?.type === "receive"} onOpenChange={(o) => !o && close()} onSaved={refresh} />
      <AdjustDialog item={dialog?.type === "adjust" ? dialog.item : null} open={dialog?.type === "adjust"} onOpenChange={(o) => !o && close()} onSaved={refresh} />
      <HistoryDialog item={dialog?.type === "history" ? dialog.item : null} open={dialog?.type === "history"} onOpenChange={(o) => !o && close()} />
      <AlertsDialog kind={kind} open={dialog?.type === "alerts"} onOpenChange={(o) => !o && close()} />
      <InvoiceDialog kind={kind} items={items} open={dialog?.type === "invoice"} onOpenChange={(o) => !o && close()} onSaved={refresh} />
      {canManage && <ScanStockSheet kind={kind} items={items} open={dialog?.type === "scan"} onOpenChange={(o) => !o && close()} onSaved={refresh} />}
      <AlertDialog open={dialog?.type === "remove"} onOpenChange={(o) => !o && close()}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>Remove {dialog?.item?.name} from the stock list?</AlertDialogTitle>
            <AlertDialogDescription>It will no longer be offered on repairs or services. Its history is kept.</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel disabled={removing}>Keep it</AlertDialogCancel>
            <AlertDialogAction disabled={removing} onClick={(e) => { e.preventDefault(); remove(); }}>Remove {dialog?.item?.name}</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Layout>
  );
}
