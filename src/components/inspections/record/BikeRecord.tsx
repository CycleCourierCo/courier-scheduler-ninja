import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { toast } from "sonner";
import { ArrowLeft, Check, ChevronDown, ExternalLink, FileText, Loader2, MessageCircle, Pencil, Plus, PoundSterling, Send } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import { STATUS_LABELS, bayLabel, bikeName, type StatusKey } from "@/lib/inspectionStages";
import { canMarkRepaired } from "@/lib/inspectionChecklist";
import { formatRepairMinutes } from "@/lib/repairTime";
import { formatWorkshopDateTime } from "@/lib/workshopDates";
import { assignMechanic, listWorkshopMechanics } from "@/services/inspectionAssignService";
import { BikeCategoryPicker } from "@/components/inspections/BikeCategoryPicker";
import { MechanicPicker } from "@/components/inspections/workspace/MechanicPicker";
import type { StageHistoryEntry } from "@/components/inspections/StageHistory";
import { StageBar } from "./StageBar";

const gbp = (n: number) => `£${n.toFixed(2)}`;
const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);

const ISSUE_STATUS: Record<string, { label: string; variant: "success" | "warning" | "destructive" | "secondary" | "outline" }> = {
  pending: { label: "Waiting for answer", variant: "warning" },
  approved: { label: "Approved", variant: "success" },
  repaired: { label: "Repaired", variant: "secondary" },
  resolved: { label: "Resolved", variant: "secondary" },
  declined: { label: "Declined", variant: "destructive" },
};
const ORDER = ["approved", "pending", "repaired", "resolved", "declined"];

export interface BikeRecordProps {
  bike: any;
  status: StatusKey;
  backTo: string;
  canManage: boolean;
  overdue: { workingDays: number } | null;
  /** e.g. "In workshop 3 days"; null when the bike hasn't arrived. */
  workshopTime: string | null;
  collectedAt: string | null;
  /** Booked time for the bike; null when this user may not see times. */
  bikeTime: string | null;
  /** Minutes for one repair; undefined when times are hidden from this user. */
  issueMinutes?: (issue: any) => number | null;
  photos: string[];
  onPhotos: () => void;
  unread: number;
  onMessage?: () => void;
  onViewOrder?: () => void;
  onReport?: () => void;
  reportBusy?: boolean;
  /** Opens this bike's invoice; shown once the work is finished. */
  onInvoice?: () => void;
  inspectaBike?: { linked: boolean; reportUrl?: string | null; busy: boolean; onSend: () => void };
  onChase?: () => void;
  chaseBusy?: boolean;
  primary: { label: string; busy?: boolean; onClick: () => void };
  onEditBay?: () => void;
  onCategory?: (v: string) => void;
  onRepairDone: (issueId: string) => void;
  repairBusy: boolean;
  onAddIssue?: () => void;
  cleaning?: { tasks: { key: string; label: string; done: boolean; by?: string | null }[]; busy: boolean; onToggle: (key: string, done: boolean) => void };
  notes: React.ReactNode;
  history: StageHistoryEntry[];
  stageLabel: (status: string) => string;
  /** Every other control for the bike (prices, approvals, parts, invoices). */
  children: React.ReactNode;
  detailsOpen: boolean;
  onDetailsOpen: (open: boolean) => void;
}

const Fact = ({ label, children, sub }: { label: string; children: React.ReactNode; sub?: React.ReactNode }) => (
  <div className="min-w-0 p-3 sm:p-4">
    <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
    <div className="mt-1 min-w-0 break-words font-semibold">{children}</div>
    {sub && <p className="text-sm text-muted-foreground">{sub}</p>}
  </div>
);

/** One bike: where it is, what happens next, its repairs and quote, notes and history. */
export default function BikeRecord(p: BikeRecordProps) {
  const { bike, status } = p;
  const inspection = bike.inspection;
  const issues: any[] = bike.issues || [];
  const queryClient = useQueryClient();
  const [showRepaired, setShowRepaired] = useState(false);
  const [showAllActivity, setShowAllActivity] = useState(false);

  const staff = useQuery({ queryKey: ["inspection-mechanics"], queryFn: listWorkshopMechanics, staleTime: 60_000, enabled: p.canManage });
  const assign = useMutation({
    mutationFn: (mechanicId: string | null) => assignMechanic([bike], mechanicId),
    onSuccess: (_n, mechanicId) => toast.success(mechanicId ? "Mechanic saved" : "Mechanic removed"),
    onError: (e: Error) => toast.error(`Mechanic not saved. ${e.message}`),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["bicycle-inspections"] }),
  });

  const sorted = [...issues].sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status));
  const done = sorted.filter((i) => i.status === "repaired" || i.status === "resolved");
  const collapse = done.length > 2 && !showRepaired;
  const visible = collapse ? sorted.filter((i) => !done.includes(i)) : sorted;
  const approved = issues.filter((i) => i.status === "approved" || i.status === "repaired");
  const left = issues.filter((i) => i.status === "approved").length;
  const declined = issues.filter((i) => i.status === "declined").length;
  const quoted = issues.filter((i) => i.status !== "declined");
  const sum = (list: any[], key: string) => list.reduce((s, i) => s + num(i[key]), 0);
  const minutes = (list: any[]) => (p.issueMinutes ? list.reduce((s, i) => s + (p.issueMinutes!(i) ?? 0), 0) : null);
  const showTime = !!p.issueMinutes;
  const isWalkIn = !!bike.workshop_only;
  const name = bikeName(bike);
  const bay = bayLabel(bike.storage_locations);
  const history = [...p.history].sort((a, b) => b.changed_at.localeCompare(a.changed_at));
  const shownHistory = showAllActivity ? history : history.slice(0, 5);
  const meta = isWalkIn
    ? [inspection?.reference && `Ref ${inspection.reference}`, inspection?.customer_name || inspection?.customer_email || "Walk-in customer"]
    : [`#${bike.tracking_number}`, `${bike.sender?.name || "Sender"} → ${bike.receiver?.name || "Receiver"}`, bike.booking_customer_name,
        bike.customer_order_number && `Order #${bike.customer_order_number}`];

  return (
    <div className="space-y-4">
      <nav aria-label="Breadcrumb" className="text-sm">
        <Link to={p.backTo} className="inline-flex min-h-11 items-center gap-1 font-medium text-primary underline-offset-4 hover:underline">
          <ArrowLeft className="h-4 w-4" aria-hidden />Inspections
        </Link>
        <span className="text-muted-foreground"> / {STATUS_LABELS[status]}</span>
      </nav>

      <section className="space-y-4 rounded-xl border bg-card p-4 sm:p-5" aria-label="Bike">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
          <div className="flex min-w-0 flex-1 gap-4">
            {p.photos.length > 0 ? (
              <button type="button" onClick={p.onPhotos} aria-label={`View collection photos for ${name}`}
                className="h-20 w-20 shrink-0 overflow-hidden rounded-lg border bg-muted hover:opacity-80 sm:h-24 sm:w-24">
                <img src={p.photos[0]} alt={`${name} at collection`} loading="lazy" className="h-full w-full object-cover" />
              </button>
            ) : (
              <div className="hidden h-24 w-24 shrink-0 items-center justify-center rounded-lg bg-muted text-xs text-muted-foreground sm:flex">No photo</div>
            )}
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="min-w-0 break-words text-2xl font-bold">{name}</h1>
                {inspection && <Badge variant="secondary">{inspection.inspection_type === "inspection_only" ? "Inspection only" : "Inspection & service"}</Badge>}
                {isWalkIn && <Badge variant="outline">Workshop only</Badge>}
              </div>
              <p className="mt-1 break-words text-muted-foreground">{meta.filter(Boolean).join(" · ")}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {p.onMessage && (
                  <Button variant="outline" className="min-h-11" onClick={p.onMessage}>
                    <MessageCircle className="mr-2 h-4 w-4" />Message customer
                    {p.unread > 0 && <Badge className="ml-2">{p.unread === 1 ? "New reply" : `${p.unread} new`}</Badge>}
                  </Button>
                )}
                {p.onViewOrder && <Button variant="outline" className="min-h-11" onClick={p.onViewOrder}><ExternalLink className="mr-2 h-4 w-4" />View order</Button>}
                {p.onReport && (
                  <Button variant="outline" className="min-h-11" onClick={p.onReport} disabled={p.reportBusy}>
                    {p.reportBusy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileText className="mr-2 h-4 w-4" />}Download report
                  </Button>
                )}
                {p.onInvoice && <Button variant="outline" className="min-h-11" onClick={p.onInvoice}><PoundSterling className="mr-2 h-4 w-4" />Invoice</Button>}
                {p.inspectaBike && (p.inspectaBike.linked ? (
                  p.inspectaBike.reportUrl
                    ? <Button variant="outline" className="min-h-11" onClick={() => window.open(p.inspectaBike!.reportUrl!, "_blank", "noopener")}><ExternalLink className="mr-2 h-4 w-4" />InspectaBike report</Button>
                    : <Badge variant="secondary" className="self-center">InspectaBike linked</Badge>
                ) : (
                  <Button variant="outline" className="min-h-11" onClick={p.inspectaBike.onSend} disabled={p.inspectaBike.busy}>
                    {p.inspectaBike.busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}Send to InspectaBike
                  </Button>
                ))}
              </div>
            </div>
          </div>

          <div className="w-full space-y-3 lg:w-[26rem] lg:shrink-0">
            <StageBar status={status} />
            {p.overdue ? (
              <div role="status" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3">
                <p className="font-semibold text-destructive">Overdue · {p.overdue.workingDays} working day{p.overdue.workingDays === 1 ? "" : "s"}</p>
                <p className="text-sm">{[p.workshopTime, approved.length ? `${left} of ${approved.length} repairs left` : null].filter(Boolean).join(" · ")}</p>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                {[STATUS_LABELS[status], p.workshopTime, approved.length ? `${left} of ${approved.length} repairs left` : null].filter(Boolean).join(" · ")}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              {p.overdue && p.onChase && <Button variant="outline" className="h-12 flex-1" onClick={p.onChase} disabled={p.chaseBusy}>Chase mechanic</Button>}
              <Button className="h-12 flex-[2]" onClick={p.primary.onClick} disabled={p.primary.busy} aria-busy={p.primary.busy}>
                {p.primary.busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{p.primary.label}
              </Button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 divide-x divide-y overflow-hidden rounded-lg border sm:grid-cols-3 lg:grid-cols-6 lg:divide-y-0 [&>*:nth-child(odd)]:border-l-0 sm:[&>*]:border-l lg:[&>*:first-child]:border-l-0">
          <Fact label="Bay">
            {p.onEditBay ? (
              <button type="button" className="inline-flex min-h-11 items-center gap-1 text-left hover:underline" onClick={p.onEditBay} aria-label={bay ? `Change bay ${bay}` : "Set bay"}>
                {bay || "No bay"}<Pencil className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
              </button>
            ) : bay || "No bay"}
          </Fact>
          <Fact label="Category">
            {p.onCategory && inspection?.id
              ? <BikeCategoryPicker value={inspection.bike_type ?? null} onChange={p.onCategory} placeholder="Set category…" buttonClassName="h-11" />
              : inspection?.bike_type || <span className="text-status-waiting">Not set</span>}
          </Fact>
          <Fact label="Frame size" sub={bike.frame_size ? `Booked ${bike.frame_size}` : undefined}>
            {inspection?.actual_frame_size || <span className="text-status-waiting">Not checked</span>}
          </Fact>
          <Fact label="Mechanic">
            {p.canManage ? (
              <MechanicPicker mechanics={staff.data?.mechanics ?? []} unavailable={staff.isError ? "Mechanics didn't load. Try again in a moment." : null}
                currentId={inspection?.assigned_mechanic_id ?? null} currentName={inspection?.assigned_mechanic_name ?? null}
                bikeLabel={name} busy={assign.isPending} onPick={(id) => assign.mutate(id)} />
            ) : inspection?.assigned_mechanic_name || "Nobody yet"}
          </Fact>
          {p.bikeTime != null && <Fact label="Booked time">{p.bikeTime}</Fact>}
          <Fact label="Collected">{p.collectedAt ? format(new Date(p.collectedAt), "d MMM yyyy") : isWalkIn ? "Walk-in" : "Not yet"}</Fact>
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-4">
          <section className="overflow-hidden rounded-xl border bg-card" aria-label="Repairs and quote">
            <header className="flex flex-wrap items-center gap-2 p-4">
              <h2 className="mr-auto text-xl font-semibold">Repairs &amp; quote</h2>
              {issues.length > 0 && <Badge variant="success">{approved.length} approved</Badge>}
              {issues.length > 0 && <Badge variant="secondary">{declined} declined</Badge>}
              {p.onAddIssue && <Button variant="outline" className="min-h-11" onClick={p.onAddIssue}><Plus className="mr-1 h-4 w-4" />Add issue</Button>}
            </header>
            {issues.length === 0 ? (
              <p className="border-t px-4 py-8 text-center text-muted-foreground">
                {status === "awaiting" || status === "collected" ? "No inspection yet. Start the inspection to record what the bike needs." : "No issues were found on this bike."}
              </p>
            ) : (
              <ul className="divide-y border-t">
                <li className="hidden grid-cols-[minmax(0,1fr)_9rem_5rem_5rem_4.5rem_5.5rem] gap-3 bg-muted/50 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground md:grid" aria-hidden>
                  <span>Repair</span><span>Status</span><span className="text-right">Parts</span><span className="text-right">Labour</span><span className="text-right">{showTime ? "Time" : ""}</span><span />
                </li>
                {visible.map((issue) => {
                  const st = issue.estimated_cost == null && issue.status === "pending" && inspection?.status === "awaiting_pricing"
                    ? { label: "To price", variant: "outline" as const } : ISSUE_STATUS[issue.status] ?? { label: issue.status, variant: "outline" as const };
                  const photoCount = (issue.inspection_issue_photos || []).length;
                  const mins = p.issueMinutes?.(issue);
                  const sub = [issue.part_name && `Part: ${issue.part_name}`, photoCount ? `${photoCount} photo${photoCount === 1 ? "" : "s"}` : null,
                    issue.parts_arrived && issue.parts_arrived_at ? `Parts arrived ${formatWorkshopDateTime(issue.parts_arrived_at)}` : issue.parts_ordered && !issue.parts_arrived ? "Parts on order" : null,
                    issue.billing_party === "receiver" ? "Receiver pays" : null].filter(Boolean).join(" · ");
                  const split = issue.parts_cost != null || issue.labour_cost != null;
                  return (
                    <li key={issue.id} className="grid grid-cols-2 items-center gap-x-3 gap-y-1 px-4 py-3 md:grid-cols-[minmax(0,1fr)_9rem_5rem_5rem_4.5rem_5.5rem]">
                      <div className="col-span-2 min-w-0 md:col-span-1">
                        <p className="break-words font-semibold">{issue.issue_description || issue.description}</p>
                        {sub && <p className="break-words text-sm text-muted-foreground">{sub}</p>}
                      </div>
                      <div><Badge variant={st.variant}>{(issue.status === "repaired" || issue.status === "resolved") && <Check className="mr-1 h-3 w-3" />}{st.label}</Badge></div>
                      <p className="text-right tabular-nums md:hidden">{issue.estimated_cost == null ? "To price" : gbp(num(issue.estimated_cost))}{mins != null ? ` · ${formatRepairMinutes(mins)}` : ""}</p>
                      <p className="hidden text-right tabular-nums md:block">{split ? gbp(num(issue.parts_cost)) : "—"}</p>
                      <p className="hidden text-right tabular-nums md:block">{split ? gbp(num(issue.labour_cost)) : issue.estimated_cost != null ? gbp(num(issue.estimated_cost)) : "—"}</p>
                      <p className="hidden text-right tabular-nums md:block">{showTime && mins != null ? formatRepairMinutes(mins) : ""}</p>
                      <div className="col-span-2 md:col-span-1 md:text-right">
                        {p.canManage && canMarkRepaired(inspection?.status, issue) && (
                          <Button className="min-h-11 w-full md:w-auto" onClick={() => p.onRepairDone(issue.id)} disabled={p.repairBusy} aria-label={`Mark ${issue.issue_description || "repair"} done`}>Done</Button>
                        )}
                      </div>
                    </li>
                  );
                })}
                {collapse && (
                  <li className="grid grid-cols-2 items-center gap-x-3 px-4 py-3 md:grid-cols-[minmax(0,1fr)_9rem_5rem_5rem_4.5rem_5.5rem]">
                    <div className="col-span-2 md:col-span-2">
                      <p className="font-semibold">{done.length} repaired</p>
                      <button type="button" className="min-h-11 text-sm text-primary underline" onClick={() => setShowRepaired(true)}>Show all</button>
                    </div>
                    <p className="hidden text-right tabular-nums md:block">{gbp(sum(done, "parts_cost"))}</p>
                    <p className="hidden text-right tabular-nums md:block">{gbp(sum(done, "labour_cost"))}</p>
                    <p className="hidden text-right tabular-nums md:block">{showTime ? formatRepairMinutes(minutes(done) ?? 0) : ""}</p>
                    <span />
                  </li>
                )}
                <li className="grid grid-cols-2 items-center gap-x-3 bg-muted/30 px-4 py-3 font-semibold md:grid-cols-[minmax(0,1fr)_9rem_5rem_5rem_4.5rem_5.5rem]">
                  <p className="col-span-2 md:col-span-2">Quoted{declined ? " (not declined)" : ""} · approved {gbp(sum(approved, "estimated_cost"))}</p>
                  <p className="hidden text-right tabular-nums md:block">{gbp(sum(quoted, "parts_cost"))}</p>
                  <p className="hidden text-right tabular-nums md:block">{gbp(sum(quoted, "labour_cost"))}</p>
                  <p className="hidden text-right tabular-nums md:block">{showTime ? formatRepairMinutes(minutes(quoted) ?? 0) : ""}</p>
                  <p className="col-span-2 text-right tabular-nums md:col-span-1" data-testid="quoted-total">{gbp(sum(quoted, "estimated_cost"))}</p>
                </li>
              </ul>
            )}
          </section>

          {p.cleaning && (
            <section className="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-4" aria-label="Cleaning">
              <h2 className="text-xl font-semibold">Cleaning</h2>
              {p.cleaning.tasks.map((t) => (
                <label key={t.key} className={cn("inline-flex min-h-12 items-center gap-3 rounded-lg border px-4", !p.canManage && "opacity-80")} title={t.done && t.by ? `Done by ${t.by}` : undefined}>
                  <Checkbox checked={t.done} disabled={!p.canManage || p.cleaning!.busy} onCheckedChange={(on) => p.cleaning!.onToggle(t.key, !!on)} />
                  {t.label}
                </label>
              ))}
              <p className="ml-auto text-sm text-muted-foreground">{p.cleaning.tasks.filter((t) => t.done).length} of {p.cleaning.tasks.length} done</p>
            </section>
          )}

          <section id="bike-controls" className="rounded-xl border bg-card" aria-label="All details and actions">
            <button type="button" aria-expanded={p.detailsOpen} onClick={() => p.onDetailsOpen(!p.detailsOpen)}
              className="flex min-h-14 w-full items-center justify-between gap-3 px-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <span>
                <span className="block text-xl font-semibold">All details and actions</span>
                <span className="block text-sm text-muted-foreground">Prices, approvals, parts, photos, invoices and status changes</span>
              </span>
              <ChevronDown className={cn("h-5 w-5 shrink-0 transition-transform", p.detailsOpen && "rotate-180")} aria-hidden />
            </button>
            {p.detailsOpen && <div className="border-t p-2 sm:p-4">{p.children}</div>}
          </section>
        </div>

        <aside className="min-w-0 space-y-4">
          <section className="rounded-xl border bg-card p-4" aria-label="Notes">
            <h2 className="mb-3 text-xl font-semibold">Notes</h2>
            {p.notes}
          </section>
          <section className="rounded-xl border bg-card p-4" aria-label="Activity">
            <h2 className="mb-3 text-xl font-semibold">Activity</h2>
            {history.length === 0 ? <p className="text-sm text-muted-foreground">Nothing recorded yet.</p> : (
              <ol className="space-y-3">
                {p.overdue && (
                  <li className="flex gap-3">
                    <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-destructive" aria-hidden />
                    <div><p>Overdue by {p.overdue.workingDays} working day{p.overdue.workingDays === 1 ? "" : "s"}</p><p className="text-sm text-muted-foreground">Today</p></div>
                  </li>
                )}
                {shownHistory.map((row) => (
                  <li key={row.id} className="flex gap-3">
                    <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-primary" aria-hidden />
                    <div className="min-w-0">
                      <p className="break-words">Moved to {p.stageLabel(row.to_status)}</p>
                      <p className="text-sm text-muted-foreground">
                        {[row.changed_by_name, `${row.is_estimate ? "about " : ""}${formatWorkshopDateTime(row.changed_at)}`].filter(Boolean).join(" · ")}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            )}
            {history.length > 5 && (
              <button type="button" className="mt-2 min-h-11 text-sm font-medium text-primary underline" onClick={() => setShowAllActivity((v) => !v)}>
                {showAllActivity ? "Show less" : "Show all activity"}
              </button>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
