import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { toast } from "sonner";
import { AlertTriangle, Calendar, ChevronRight, Columns3, List, ListFilter, Loader2, Package, Phone, Plus, Search, User, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TableSkeletonRows, CardListSkeleton, TableEmptyRow } from "@/components/ui/table-states";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";
import {
  STAGES, STATUS_LABELS, STATUS_ORDER, QUICK_VIEW_LABELS, bayLabel, bikeName, collectedAge, inspectionsCsv,
  isListScope, nextAction, type ListScope, type QuickView, type StatusKey,
} from "@/lib/inspectionStages";
import { assignMechanic, listWorkshopMechanics } from "@/services/inspectionAssignService";
import { getOrder } from "@/services/fetchOrderService";
import { generateBulkCollectionLabels } from "@/utils/labelUtils";
import InspectionFilters, {
  EMPTY_INSPECTION_FILTERS, countActiveInspectionFilters, type InspectionFilterOptions, type InspectionFilterState,
} from "./InspectionFilters";
import { StageCards } from "./workspace/StageCards";
import { AttentionStrip } from "./workspace/AttentionStrip";
import { InspectionBoard } from "./workspace/InspectionBoard";
import { StageBar } from "./record/StageBar";
import { MechanicAvatar, MechanicPicker } from "./workspace/MechanicPicker";
import type { RowInfo } from "./workspace/types";

export type InspectionSort = "oldest_collected" | "newest_collected" | "tracking_asc";
const SORT_LABELS: Record<InspectionSort, string> = {
  oldest_collected: "Oldest collected",
  newest_collected: "Newest collected",
  tracking_asc: "Tracking # A→Z",
};
const CAPACITY_HOURS_PER_MECHANIC = 8;
type View = "list" | "board" | "schedule" | "stages";

interface Props {
  buckets: Record<StatusKey, any[]>;
  overdue: any[];
  loading: boolean;
  userId?: string | null;
  isAdmin: boolean;
  search: string;
  onSearch: (value: string) => void;
  sort: InspectionSort;
  onSort: (value: InspectionSort) => void;
  filters: InspectionFilterState;
  onFilters: (next: InspectionFilterState) => void;
  filterOptions: InspectionFilterOptions;
  quickView: QuickView | null;
  onQuickView: (view: QuickView | null) => void;
  /** Per-bike estimate, or null when this user may not see it. */
  bikeTime: (bike: any) => string | null;
  /** Work still waiting across these bikes: formatted label and minutes, or null while times load. */
  pendingTime: (bikes: any[]) => { label: string; minutes: number } | null;
  collectedAt: (bike: any) => string | null;
  overdueDays: (bike: any) => number;
  unread: (bike: any) => number;
  /** Opens the bike's own page; focusControls jumps to its detailed actions. */
  onOpen: (bike: any, focusControls?: boolean) => void;
  /** Runs the bike's next step, or opens the bike when the step needs a choice. */
  onStep: (bike: any, status: StatusKey) => void;
  stepLabel: (bike: any, status: StatusKey) => string;
  stepBusy: (bike: any) => boolean;
  onMessage?: (bike: any) => void;
  onReportIssue: (bike: any) => void;
  onStart: (bike: any) => void;
  onNew: () => void;
  schedule: React.ReactNode;
  notice?: React.ReactNode;
}

const FILTER_CHIP_LABELS: [keyof InspectionFilterState, string][] = [
  ["customer", "Customer"], ["inspector", "Inspected by"], ["repairer", "Repaired by"], ["bikeType", "Category"], ["billing", "Billing"],
  ["datePreset", "Collected"], ["bookedPreset", "Booked"],
];
const PRESET_TEXT: Record<string, string> = { "7d": "last 7 days", "30d": "last 30 days", month: "this month", custom: "chosen dates" };

export default function InspectionWorkspace(props: Props) {
  const {
    buckets, overdue, loading, userId, isAdmin, search, onSearch, sort, onSort, filters, onFilters, filterOptions,
    quickView, onQuickView, bikeTime, pendingTime, collectedAt, overdueDays, unread, onOpen, onStep, stepLabel, stepBusy, onMessage, onReportIssue, onStart, onNew, schedule, notice,
  } = props;
  const isMobile = useIsMobile();
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const searchRef = useRef<HTMLInputElement>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [filterSheet, setFilterSheet] = useState(false);
  const [showEmptyStages, setShowEmptyStages] = useState(false);
  const [bulkBusy, setBulkBusy] = useState<"labels" | null>(null);

  const setParam = (patch: Record<string, string | null>) =>
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      for (const [k, v] of Object.entries(patch)) { if (v) next.set(k, v); else next.delete(k); }
      return next;
    }, { replace: true });

  const rawScope = params.get("s");
  const chosen: ListScope = isListScope(rawScope) ? rawScope : "awaiting";
  const rawView = params.get("v");
  const view: View = rawView === "board" || rawView === "schedule" || rawView === "stages" ? rawView : "list";
  const openId = params.get("bike");
  const searching = search.trim().length > 0;
  // A search looks through every status, so a match is never hidden behind another tab.
  const scope: ListScope = searching ? "all" : chosen;

  // "/" jumps to the search box.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      e.preventDefault();
      searchRef.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const staff = useQuery({ queryKey: ["inspection-mechanics"], queryFn: listWorkshopMechanics, staleTime: 60_000 });
  const mechanics = staff.data?.mechanics ?? [];
  const mechanicsUnavailable = staff.isError ? "Mechanics didn't load. Try again in a moment." : null;

  const assign = useMutation({
    mutationFn: ({ bikes, mechanicId }: { bikes: any[]; mechanicId: string | null }) => assignMechanic(bikes, mechanicId),
    onSuccess: (count, vars) => {
      const who = mechanics.find((m) => m.id === vars.mechanicId)?.name;
      toast.success(vars.mechanicId ? `${count === 1 ? "Bike" : `${count} bikes`} given to ${who || "mechanic"}` : "Mechanic removed");
      setSelected(new Set());
    },
    onError: (e: Error) => toast.error(`Mechanic not saved. ${e.message}`),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["bicycle-inspections"] }),
  });

  // Each bike's main status: the first bucket it sits in, in workflow order.
  const { statusOf, allBikes, byId } = useMemo(() => {
    const statusOf = new Map<string, StatusKey>();
    const byId = new Map<string, any>();
    const allBikes: any[] = [];
    for (const status of STATUS_ORDER) {
      for (const bike of buckets[status]) {
        if (statusOf.has(bike.id)) continue;
        statusOf.set(bike.id, status);
        byId.set(bike.id, bike);
        allBikes.push(bike);
      }
    }
    return { statusOf, allBikes, byId };
  }, [buckets]);

  const counts = useMemo(
    () => Object.fromEntries(STATUS_ORDER.map((s) => [s, buckets[s].length])) as Record<StatusKey, number>,
    [buckets],
  );
  const inWorkshop = useMemo(() => {
    const ids = new Set<string>();
    for (const s of ["collected", "pricing", "issues", "pending-receiver", "awaiting-parts", "awaiting-repair"] as StatusKey[]) {
      for (const b of buckets[s]) ids.add(b.id);
    }
    return allBikes.filter((b) => ids.has(b.id));
  }, [buckets, allBikes]);

  const rows: any[] = scope === "all" ? allBikes : scope === "overdue" ? overdue : buckets[scope];
  const heading = scope === "all" ? (searching ? `Results for “${search.trim()}”` : "All bikes") : scope === "overdue" ? "Overdue" : STATUS_LABELS[scope];

  const info = (bike: any): RowInfo => {
    const at = collectedAt(bike);
    const days = overdueDays(bike);
    return {
      status: scope !== "all" && scope !== "overdue" ? scope : statusOf.get(bike.id) ?? "awaiting",
      category: bike.inspection?.bike_type || null,
      bay: bayLabel(bike.storage_locations),
      tracking: bike.tracking_number ? `#${bike.tracking_number}` : null,
      customer: bike.booking_customer_name || null,
      orderRef: bike.workshop_only ? "Walk-in" : bike.customer_order_number ? `#${bike.customer_order_number}` : null,
      collectedAt: at,
      age: collectedAge(at),
      time: bikeTime(bike),
      mechanicId: bike.inspection?.assigned_mechanic_id ?? null,
      mechanicName: bike.inspection?.assigned_mechanic_name ?? null,
      overdue: days > 0,
      overdueDays: days,
      unread: unread(bike),
    };
  };

  const waiting = pendingTime(rows);
  const stageTime = (statuses: StatusKey[]) => pendingTime(statuses.flatMap((s) => buckets[s]))?.label ?? null;
  const workshopTime = pendingTime(inWorkshop);
  const onShift = staff.data?.onShift ?? null;
  const workload = workshopTime
    ? `Work waiting: ${workshopTime.label}${onShift ? ` · ${onShift * CAPACITY_HOURS_PER_MECHANIC}h capacity today` : ""}`
    : null;

  // A phone shows quick actions first; a desktop goes straight to the bike's page.
  const openBike = (bike: any) => { if (isMobile) setParam({ bike: bike.id }); else onOpen(bike); };
  const selectScope = (s: ListScope) => { setSelected(new Set()); onSearch(""); setParam({ s, v: view === "list" || view === "stages" ? null : view, q: null }); };
  const activeFilters = countActiveInspectionFilters(filters) + (quickView ? 1 : 0);
  const opened = openId ? byId.get(openId) : null;

  const selectedBikes = rows.filter((b) => selected.has(b.id));
  const toggle = (id: string, on: boolean) => setSelected((prev) => { const next = new Set(prev); if (on) next.add(id); else next.delete(id); return next; });

  const exportSelected = () => {
    const csv = inspectionsCsv(selectedBikes.map((b) => {
      const i = info(b);
      return {
        bike: bikeName(b), category: i.category || "", bay: i.bay || "", tracking: b.tracking_number || "",
        customer: i.customer || "", status: STATUS_LABELS[i.status],
        collected: i.collectedAt ? format(new Date(i.collectedAt), "yyyy-MM-dd") : "", mechanic: i.mechanicName || "",
      };
    }));
    const url = URL.createObjectURL(new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url; a.download = `inspections-${format(new Date(), "yyyy-MM-dd")}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const printLabels = async () => {
    const withJobs = selectedBikes.filter((b) => !b.workshop_only);
    if (withJobs.length === 0) { toast.info("Walk-in bikes have no courier label to print."); return; }
    setBulkBusy("labels");
    try {
      const orders = (await Promise.all(withJobs.map((b) => getOrder(b.id)))).filter(Boolean) as any[];
      if (orders.length === 0) throw new Error("The bookings didn't load");
      await generateBulkCollectionLabels(orders);
    } catch (e) {
      toast.error(`Labels not made. ${e instanceof Error ? e.message : ""}`.trim());
    } finally {
      setBulkBusy(null);
    }
  };

  const subtitle = [
    format(new Date(), "EEEE d MMM"),
    `${inWorkshop.length} bike${inWorkshop.length === 1 ? "" : "s"} in the workshop`,
    onShift != null ? `${onShift} mechanic${onShift === 1 ? "" : "s"} on shift` : null,
  ].filter(Boolean).join(" · ");

  const quickChips = (
    <>
      {(Object.keys(QUICK_VIEW_LABELS) as QuickView[]).map((q) => (
        <button
          key={q}
          type="button"
          aria-pressed={quickView === q}
          onClick={() => onQuickView(quickView === q ? null : q)}
          className={cn(
            "inline-flex min-h-11 items-center rounded-full border px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            quickView === q ? "border-primary bg-secondary font-medium" : "bg-card hover:bg-muted",
          )}
        >
          {QUICK_VIEW_LABELS[q]}
        </button>
      ))}
    </>
  );

  const filterChips = FILTER_CHIP_LABELS.filter(([key]) => filters[key] !== "all").map(([key, label]) => (
    <span key={key} className="inline-flex min-h-11 items-center gap-1 rounded-full border bg-card pl-3 pr-1 text-sm">
      <span className="max-w-[14rem] truncate">{label}: {PRESET_TEXT[String(filters[key])] ?? String(filters[key])}</span>
      <button
        type="button"
        aria-label={`Remove ${label} filter`}
        className="inline-flex h-9 w-9 items-center justify-center rounded-full hover:bg-muted"
        onClick={() => onFilters({
          ...filters, [key]: "all",
          ...(key === "datePreset" ? { from: undefined, to: undefined } : {}),
          ...(key === "bookedPreset" ? { bookedFrom: undefined, bookedTo: undefined } : {}),
        } as InspectionFilterState)}
      >
        <X className="h-4 w-4" />
      </button>
    </span>
  ));

  const nextButton = (bike: any, i: RowInfo, full = false) => (
    <Button
      variant="outline"
      className={cn("min-h-11 whitespace-nowrap", full && "w-full")}
      disabled={stepBusy(bike)}
      onClick={(e) => { e.stopPropagation(); onStep(bike, i.status); }}
    >
      {stepBusy(bike) && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}{stepLabel(bike, i.status)}
    </Button>
  );

  const emptyText = searching
    ? `No bike matches “${search.trim()}”.`
    : activeFilters > 0 ? `No ${heading.toLowerCase()} bikes match these filters.` : `No bikes in ${heading}.`;

  const closeSheet = () => setParam({ bike: null });
  const openedInfo = opened ? { ...info(opened), status: statusOf.get(opened.id) ?? "awaiting" } as RowInfo : null;
  const tile = "flex min-h-24 flex-col items-start gap-1 rounded-xl border bg-card p-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
  // Phone: the handful of things a mechanic does at the bike, with the full page one tap further.
  const bikeSheet = (
    <Sheet open={!!opened} onOpenChange={(o) => { if (!o) closeSheet(); }}>
      <SheetContent side="bottom" className="max-h-[90dvh] overflow-y-auto rounded-t-2xl pb-[max(1rem,env(safe-area-inset-bottom))]">
        {opened && openedInfo && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              {openedInfo.overdue && <Badge variant="destructive">Overdue · {openedInfo.overdueDays} day{openedInfo.overdueDays === 1 ? "" : "s"}</Badge>}
              <Badge variant="secondary">{STATUS_LABELS[openedInfo.status]}</Badge>
              {openedInfo.unread > 0 && <Badge>New reply</Badge>}
            </div>
            <SheetHeader className="space-y-1 text-left">
              <SheetTitle className="break-words text-2xl">{bikeName(opened)}</SheetTitle>
              <SheetDescription className="break-words text-base">
                {[openedInfo.bay && `Bay ${openedInfo.bay}`, openedInfo.category, openedInfo.customer, openedInfo.time && `est. ${openedInfo.time}`].filter(Boolean).join(" · ") || openedInfo.tracking}
              </SheetDescription>
            </SheetHeader>
            <StageBar status={openedInfo.status} />
            <Button className="h-14 w-full text-base" disabled={stepBusy(opened)} onClick={() => { closeSheet(); onStep(opened, openedInfo.status); }}>
              {stepBusy(opened) && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{stepLabel(opened, openedInfo.status)}
            </Button>
            <div className="grid grid-cols-2 gap-3">
              <MechanicPicker unavailable={mechanicsUnavailable} mechanics={mechanics} currentId={openedInfo.mechanicId} currentName={openedInfo.mechanicName} bikeLabel={bikeName(opened)}
                onPick={(id) => assign.mutate({ bikes: [opened], mechanicId: id })}
                trigger={
                  <button type="button" className={tile}>
                    <User className="h-5 w-5 text-primary" aria-hidden />
                    <span className="font-semibold">Assign mechanic</span>
                    <span className="text-sm text-muted-foreground">{assign.isPending ? "Saving…" : openedInfo.mechanicName || "Nobody yet"}</span>
                  </button>
                } />
              <button type="button" className={tile} onClick={() => { closeSheet(); onReportIssue(opened); }}>
                <AlertTriangle className="h-5 w-5 text-primary" aria-hidden />
                <span className="font-semibold">Report issue</span>
                <span className="text-sm text-muted-foreground">Photo + note</span>
              </button>
              {onMessage && (
                <button type="button" className={tile} onClick={() => { closeSheet(); onMessage(opened); }}>
                  <Phone className="h-5 w-5 text-primary" aria-hidden />
                  <span className="font-semibold">Contact customer</span>
                  <span className="text-sm text-muted-foreground">WhatsApp or email</span>
                </button>
              )}
              <button type="button" className={tile} onClick={() => onOpen(opened, true)}>
                <Package className="h-5 w-5 text-primary" aria-hidden />
                <span className="font-semibold">Order parts</span>
                <span className="text-sm text-muted-foreground">Parts and prices on the bike</span>
              </button>
            </div>
            <button type="button" className="flex min-h-12 w-full items-center justify-center gap-1 font-semibold text-primary" onClick={() => onOpen(opened)}>
              Open full record<ChevronRight className="h-4 w-4" aria-hidden />
            </button>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );

  const filtersBody = (
    <InspectionFilters filters={filters} onChange={onFilters} options={filterOptions} showBilling={isAdmin} />
  );

  // ---------------------------------------------------------------- phone
  if (isMobile) {
    const tab: "queue" | "stages" | "schedule" | "mine" = view === "stages" ? "stages" : view === "schedule" ? "schedule" : quickView === "mine" ? "mine" : "queue";
    const mineRows = allBikes;
    const list = tab === "mine" ? mineRows : rows;
    const listTime = pendingTime(list);
    const goTab = (t: typeof tab) => {
      if (t === "mine") { onQuickView("mine"); setParam({ v: null }); }
      else { if (quickView === "mine") onQuickView(null); setParam({ v: t === "queue" ? null : t }); }
    };
    const stageCards = STAGES.filter((st) => showEmptyStages || st.statuses.some((s) => counts[s] > 0));
    const hiddenStages = STAGES.length - stageCards.length;
    return (
      <div className="space-y-3 pb-24">
        <div className="flex gap-2">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input ref={searchRef} value={search} onChange={(e) => onSearch(e.target.value)} placeholder="Search or scan tracking #" aria-label="Search bikes" className="h-12 pl-9" />
          </div>
          <Button variant="outline" className="relative h-12 w-12 shrink-0 p-0" aria-label={`Filters${activeFilters ? `, ${activeFilters} on` : ""}`} onClick={() => setFilterSheet(true)}>
            <ListFilter className="h-5 w-5" />
            {activeFilters > 0 && <span className="absolute -right-1.5 -top-1.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-xs font-semibold text-primary-foreground">{activeFilters}</span>}
          </Button>
        </div>
        {notice}

        {tab === "schedule" ? schedule : tab === "stages" ? (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              {[{ label: "Overdue", count: overdue.length, scope: "overdue" as ListScope }, { label: "Issues", count: counts.issues, scope: "issues" as ListScope }].map((c) => (
                <button key={c.label} type="button" onClick={() => selectScope(c.scope)} className={cn("min-h-20 rounded-xl border p-3 text-left", c.count > 0 ? "border-destructive/30 bg-destructive/5" : "bg-card")}>
                  <span className={cn("block text-2xl font-bold tabular-nums", c.count > 0 && "text-destructive")}>{c.count}</span>
                  <span className="text-sm">{c.label}</span>
                </button>
              ))}
            </div>
            {stageCards.map((st) => (
              <section key={st.key} className="rounded-xl border bg-card p-2">
                <h2 className="flex justify-between px-2 py-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  <span>{st.label}</span><span>{st.key === "billing" ? "Archive" : stageTime(st.statuses)}</span>
                </h2>
                {st.statuses.map((s) => (
                  <button key={s} type="button" onClick={() => selectScope(s)} className="flex min-h-12 w-full items-center justify-between rounded-lg px-2 text-left hover:bg-muted">
                    <span>{STATUS_LABELS[s]}</span>
                    <span className="font-semibold tabular-nums">{counts[s]}</span>
                  </button>
                ))}
              </section>
            ))}
            {(hiddenStages > 0 || showEmptyStages) && (
              <button type="button" className="min-h-11 w-full text-sm text-muted-foreground" onClick={() => setShowEmptyStages((v) => !v)}>
                {showEmptyStages ? "Hide empty stages" : `${hiddenStages} empty stage${hiddenStages === 1 ? "" : "s"} hidden · Show all`}
              </button>
            )}
          </div>
        ) : (
          <>
            {tab === "queue" && !searching && (
              <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1" role="group" aria-label="Status">
                {STATUS_ORDER.map((s) => (
                  <button
                    key={s}
                    type="button"
                    aria-pressed={chosen === s}
                    onClick={() => selectScope(s)}
                    className={cn(
                      "inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border px-4 text-sm",
                      chosen === s ? "border-primary bg-primary font-medium text-primary-foreground" : "bg-card",
                    )}
                  >
                    {STATUS_LABELS[s]}
                    <span className={cn("rounded-md px-1.5 text-xs font-semibold tabular-nums", chosen === s ? "bg-card text-foreground" : "bg-muted text-muted-foreground")}>{counts[s]}</span>
                  </button>
                ))}
              </div>
            )}
            <AttentionStrip compact overdue={overdue.length} issues={counts.issues} parts={counts["awaiting-parts"]} selected={scope} onSelect={selectScope} />
            <div className="flex items-center justify-between gap-2 text-sm">
              <p>
                <strong>{tab === "mine" ? "My bench" : heading}</strong> · {list.length} bike{list.length === 1 ? "" : "s"}
                {listTime ? <span className="text-muted-foreground"> · {listTime.label} est.</span> : null}
              </p>
              <button type="button" className="min-h-11 shrink-0 text-muted-foreground" onClick={() => onSort(sort === "oldest_collected" ? "newest_collected" : "oldest_collected")}>
                {sort === "newest_collected" ? "Newest first" : "Oldest first"} ▾
              </button>
            </div>
            {loading ? <CardListSkeleton rows={5} label="Loading bikes" /> : list.length === 0 ? (
              <p className="py-8 text-center text-muted-foreground">{tab === "mine" ? "No bikes have been given to you." : emptyText}</p>
            ) : (
              <ul className="space-y-2">
                {list.map((bike) => {
                  const i = info(bike);
                  return (
                    <li key={bike.id} className={cn("flex items-center gap-2 rounded-xl border bg-card p-3", i.overdue && "border-l-4 border-l-destructive")}>
                      <button type="button" className="min-w-0 flex-1 text-left" onClick={() => openBike(bike)}>
                        <span className="block break-words font-semibold">{bikeName(bike)}</span>
                        <span className="block break-words text-sm text-muted-foreground">
                          {[i.bay && `Bay ${i.bay}`, i.tracking, i.category, i.time].filter(Boolean).join(" · ") || i.customer}
                        </span>
                        <span className={cn("block text-sm", i.overdue || i.age?.tone === "red" ? "font-semibold text-destructive" : i.age?.tone === "amber" ? "font-semibold text-status-waiting" : "text-muted-foreground")}>
                          {i.overdue ? `Overdue · ${i.overdueDays} working day${i.overdueDays === 1 ? "" : "s"}`
                            : i.age ? (i.age.days === 0 ? "Collected today" : `Collected ${i.age.label} ago`) : "Not collected yet"}
                          {(tab === "mine" || scope === "all" || scope === "overdue") && ` · ${STATUS_LABELS[i.status]}`}
                        </span>
                        {i.unread > 0 && <Badge className="mt-1">New reply</Badge>}
                      </button>
                      <MechanicPicker unavailable={mechanicsUnavailable} variant="avatar" mechanics={mechanics} currentId={i.mechanicId} currentName={i.mechanicName} bikeLabel={bikeName(bike)}
                        busy={assign.isPending && assign.variables?.bikes[0]?.id === bike.id} onPick={(id) => assign.mutate({ bikes: [bike], mechanicId: id })} />
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}

        <Button className="fixed bottom-20 right-4 z-30 h-14 w-14 rounded-2xl p-0 shadow-lg" aria-label="New inspection" onClick={onNew}>
          <Plus className="h-6 w-6" />
        </Button>
        <nav aria-label="Inspections" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t bg-card pb-[env(safe-area-inset-bottom)]">
          {([["queue", "Queue", List], ["stages", "Stages", Columns3], ["schedule", "Schedule", Calendar], ["mine", "My bench", User]] as const).map(([key, label, Icon]) => (
            <button key={key} type="button" aria-current={tab === key ? "page" : undefined} onClick={() => goTab(key)}
              className={cn("flex min-h-16 flex-col items-center justify-center gap-1 text-xs", tab === key ? "font-semibold text-primary" : "text-muted-foreground")}>
              <Icon className="h-5 w-5" aria-hidden />{label}
            </button>
          ))}
        </nav>

        <Sheet open={filterSheet} onOpenChange={setFilterSheet}>
          <SheetContent side="bottom" className="max-h-[85vh] overflow-y-auto rounded-t-2xl">
            <SheetHeader className="text-left">
              <SheetTitle>Filters</SheetTitle>
              <SheetDescription>Narrow the bikes shown in every status.</SheetDescription>
            </SheetHeader>
            <div className="space-y-4 py-4">
              <div>
                <p className="mb-2 text-xs font-semibold uppercase text-muted-foreground">Sort</p>
                <div className="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1" role="group" aria-label="Sort">
                  {(Object.keys(SORT_LABELS) as InspectionSort[]).map((s) => (
                    <button key={s} type="button" aria-pressed={sort === s} onClick={() => onSort(s)} className={cn("min-h-11 rounded-md px-1 text-xs", sort === s && "bg-card font-semibold shadow-sm")}>{SORT_LABELS[s]}</button>
                  ))}
                </div>
              </div>
              <div>
                <p className="mb-2 text-xs font-semibold uppercase text-muted-foreground">Quick views</p>
                <div className="flex flex-wrap gap-2">{quickChips}</div>
              </div>
              {filtersBody}
            </div>
            <div className="sticky bottom-0 flex gap-2 bg-background pt-2">
              <Button variant="outline" className="h-12" onClick={() => { onFilters({ ...EMPTY_INSPECTION_FILTERS }); onQuickView(null); }}>Reset</Button>
              <Button className="h-12 flex-1" onClick={() => setFilterSheet(false)}>Show {list.length} bike{list.length === 1 ? "" : "s"}</Button>
            </div>
          </SheetContent>
        </Sheet>
        {bikeSheet}
      </div>
    );
  }

  // ---------------------------------------------------------------- desktop
  const cols = 6 + (rows.some((b) => bikeTime(b) != null) ? 1 : 0);
  const showTime = cols === 7;
  const allTicked = rows.length > 0 && rows.every((b) => selected.has(b.id));

  return (
    <div className={cn("space-y-4", selected.size > 0 && "pb-20")}>
      <div className="flex flex-wrap items-center gap-3">
        <p className="min-w-0 flex-1 text-sm text-muted-foreground">{subtitle}</p>
        <div className="relative w-full max-w-xl min-w-[16rem] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input ref={searchRef} value={search} onChange={(e) => onSearch(e.target.value)} placeholder="Search tracking #, order #, bike, customer…  ( / )" aria-label="Search bikes" className="h-11 pl-9" />
        </div>
        <Button className="h-11" onClick={onNew}><Plus className="mr-1 h-4 w-4" />New inspection</Button>
      </div>

      <AttentionStrip overdue={overdue.length} issues={counts.issues} parts={counts["awaiting-parts"]} selected={scope} onSelect={selectScope} workload={workload} />
      {notice}
      <StageCards counts={counts} stageTime={stageTime} selected={scope} onSelect={selectScope} />

      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-lg bg-muted p-1" role="group" aria-label="View">
          {(["list", "board", "schedule"] as const).map((v) => (
            <button key={v} type="button" aria-pressed={view === v} onClick={() => setParam({ v: v === "list" ? null : v })}
              className={cn("min-h-9 rounded-md px-3 text-sm capitalize", view === v ? "bg-card font-semibold shadow-sm" : "text-muted-foreground hover:text-foreground")}>
              {v}
            </button>
          ))}
        </div>
        <span className="mx-1 hidden h-6 w-px bg-border sm:block" aria-hidden />
        {quickChips}
        {filterChips}
        <Popover>
          <PopoverTrigger asChild>
            <button type="button" className="inline-flex min-h-11 items-center rounded-full border border-dashed px-3 text-sm text-muted-foreground hover:border-primary hover:text-foreground">+ Filter</button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-[min(92vw,44rem)]">{filtersBody}</PopoverContent>
        </Popover>
        <div className="ml-auto">
          <Select value={sort} onValueChange={(v) => onSort(v as InspectionSort)}>
            <SelectTrigger className="h-11 w-[200px] rounded-full" aria-label="Sort"><SelectValue /></SelectTrigger>
            <SelectContent>
              {(Object.keys(SORT_LABELS) as InspectionSort[]).map((s) => <SelectItem key={s} value={s}>Sort: {SORT_LABELS[s]}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </div>

      {view === "schedule" ? schedule : view === "board" ? (
        <InspectionBoard buckets={buckets} info={(b) => ({ ...info(b), status: statusOf.get(b.id) ?? "awaiting" })} columnTime={(b) => pendingTime(b)?.label ?? null} onOpen={openBike} onStart={onStart} />
      ) : (
        <section className="overflow-hidden rounded-xl border bg-card" aria-label={heading}>
          <header className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-4 py-3">
            <h2 className="text-lg font-semibold">{heading}</h2>
            <p className="text-sm text-muted-foreground">
              {rows.length} bike{rows.length === 1 ? "" : "s"}{waiting ? ` · ${waiting.label} estimated` : ""} · {SORT_LABELS[sort].toLowerCase()}
            </p>
            {scope === "overdue" && <p className="basis-full text-sm text-muted-foreground">Bikes past their workshop time limit (Mon–Fri working days), longest first.</p>}
          </header>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10">
                    <Checkbox checked={allTicked} aria-label="Select all bikes in this list" onCheckedChange={(on) => setSelected(on ? new Set(rows.map((b) => b.id)) : new Set())} />
                  </TableHead>
                  <TableHead>Bike</TableHead>
                  <TableHead>Customer / order</TableHead>
                  <TableHead>Collected</TableHead>
                  {showTime && <TableHead>Est.</TableHead>}
                  <TableHead>Mechanic</TableHead>
                  <TableHead>Next step</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? <TableSkeletonRows rows={8} columns={cols} lines={2} /> : rows.length === 0 ? (
                  <TableEmptyRow colSpan={cols}>{emptyText}</TableEmptyRow>
                ) : rows.map((bike) => {
                  const i = info(bike);
                  return (
                    <TableRow key={bike.id} className="cursor-pointer" data-state={selected.has(bike.id) ? "selected" : undefined} onClick={() => openBike(bike)}>
                      <TableCell onClick={(e) => e.stopPropagation()}>
                        <Checkbox checked={selected.has(bike.id)} aria-label={`Select ${bikeName(bike)}`} onCheckedChange={(on) => toggle(bike.id, !!on)} />
                      </TableCell>
                      <TableCell className="min-w-[14rem]">
                        <button type="button" className="text-left font-semibold hover:underline" onClick={(e) => { e.stopPropagation(); openBike(bike); }}>{bikeName(bike)}</button>
                        <p className="text-sm text-muted-foreground">{[i.category, i.bay && `Bay ${i.bay}`, i.tracking].filter(Boolean).join(" · ") || "—"}</p>
                        <div className="mt-0.5 flex flex-wrap gap-1">
                          {i.overdue && scope !== "overdue" && <Badge variant="destructive">Overdue · {i.overdueDays}d</Badge>}
                          {(scope === "all" || scope === "overdue") && <Badge variant="secondary">{STATUS_LABELS[i.status]}</Badge>}
                          {i.unread > 0 && <Badge>New reply</Badge>}
                        </div>
                      </TableCell>
                      <TableCell className="min-w-[10rem]">
                        <p className="break-words">{i.customer || "—"}</p>
                        {i.orderRef && <p className="text-sm text-muted-foreground">{i.orderRef}</p>}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        {i.age ? (
                          <>
                            <p className={cn(i.age.tone === "red" ? "font-semibold text-destructive" : i.age.tone === "amber" ? "font-semibold text-status-waiting" : "")}>{i.age.label}</p>
                            <p className="text-sm text-muted-foreground">{format(new Date(i.collectedAt!), "d MMM")}</p>
                          </>
                        ) : <span className="text-muted-foreground">Not yet</span>}
                      </TableCell>
                      {showTime && <TableCell className="whitespace-nowrap tabular-nums">{i.time ?? "—"}</TableCell>}
                      <TableCell onClick={(e) => e.stopPropagation()}>
                        <MechanicPicker unavailable={mechanicsUnavailable} mechanics={mechanics} currentId={i.mechanicId} currentName={i.mechanicName} bikeLabel={bikeName(bike)}
                          busy={assign.isPending && assign.variables?.bikes.length === 1 && assign.variables.bikes[0].id === bike.id}
                          onPick={(id) => assign.mutate({ bikes: [bike], mechanicId: id })} />
                      </TableCell>
                      <TableCell onClick={(e) => e.stopPropagation()}>{nextButton(bike, i)}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </section>
      )}

      {selected.size > 0 && view === "list" && (
        <div role="region" aria-label="Bulk actions" className="fixed inset-x-4 bottom-4 z-30 mx-auto flex max-w-5xl flex-wrap items-center gap-2 rounded-xl bg-foreground px-4 py-2 text-background shadow-lg">
          <p className="mr-2 text-sm font-semibold">{selectedBikes.length} bike{selectedBikes.length === 1 ? "" : "s"} selected</p>
          <MechanicPicker unavailable={mechanicsUnavailable} mechanics={mechanics} bikeLabel="the selected bikes" onPick={(id) => assign.mutate({ bikes: selectedBikes, mechanicId: id })}
            trigger={<Button variant="secondary" className="min-h-11" disabled={assign.isPending}>{assign.isPending && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Assign mechanic</Button>} />
          <Button variant="secondary" className="min-h-11" disabled={bulkBusy === "labels"} onClick={printLabels}>
            {bulkBusy === "labels" && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Print labels
          </Button>
          <Button variant="secondary" className="min-h-11" onClick={exportSelected}>Export</Button>
          <Button variant="ghost" className="ml-auto min-h-11 text-background hover:bg-background/10 hover:text-background" onClick={() => setSelected(new Set())}>Clear</Button>
        </div>
      )}
    </div>
  );
}

export { MechanicAvatar };
