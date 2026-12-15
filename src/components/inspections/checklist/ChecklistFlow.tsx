import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Check, ChevronLeft, ChevronRight, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { BikeCategoryPicker } from "@/components/inspections/BikeCategoryPicker";
import {
  checklistProgress, dropElectricAnswers, identityAnswered, issuePriceLabel, issuesSummary, passTheRest, sectionProgress,
  sectionShort, sectionsFor, type BookedBike, type ChecklistState, type IssueEntry, type ItemResult,
} from "@/lib/inspectionChecklist";
import { formatRepairMinutes } from "@/lib/repairTime";
import { formatWorkshopDateTime } from "@/lib/workshopDates";
import IssueSheet, { type Severity } from "./IssueSheet";

interface Props {
  open: boolean;
  bikeLabel: string;
  bay: string | null;
  booked: BookedBike;
  initial: ChecklistState;
  /** Set when this checklist was picked up from a saved one. */
  resumed?: { savedAt: string; savedBy: string | null } | null;
  canPickParts: boolean;
  /** Admins only: labour prices and totals. */
  showLabour: boolean;
  submitting: boolean;
  savingDraft: boolean;
  onClose: () => void;
  onSaveDraft: (state: ChecklistState) => void;
  onSubmit: (state: ChecklistState) => void;
}

const RESULT_BUTTONS: { value: ItemResult; label: string; on: string; glyph: React.ReactNode }[] = [
  { value: "pass", label: "Pass", on: "border-primary bg-primary text-primary-foreground", glyph: <Check className="h-5 w-5" aria-hidden /> },
  { value: "advisory", label: "Advisory", on: "border-status-waiting bg-status-waiting text-status-waiting-foreground", glyph: <span aria-hidden className="text-lg font-bold">!</span> },
  { value: "fail", label: "Fail", on: "border-destructive bg-destructive text-destructive-foreground", glyph: <X className="h-5 w-5" aria-hidden /> },
];

const gbp = (n: number) => `£${Number.isInteger(n) ? n : n.toFixed(2)}`;

/** The inspection, one section at a time: identity, each checklist section, then a review before it is submitted. */
export default function ChecklistFlow({ open, bikeLabel, bay, booked, initial, resumed, canPickParts, showLabour, submitting, savingDraft, onClose, onSaveDraft, onSubmit }: Props) {
  const [state, setState] = useState<ChecklistState>(initial);
  const [step, setStep] = useState<string>("identity");
  const [dirty, setDirty] = useState(false);
  const [sheet, setSheet] = useState<{ itemId: string; index: number | null } | null>(null);
  const bodyRef = useRef<HTMLDivElement>(null);

  const sections = useMemo(() => sectionsFor(state.bikeType), [state.bikeType]);
  const steps = useMemo(() => ["identity", ...sections.map((s) => s.id), "review"], [sections]);
  const stepIndex = Math.max(0, steps.indexOf(step));
  const current = sections.find((s) => s.id === step) ?? null;
  const progress = checklistProgress(state);
  const summary = issuesSummary(state);
  const identityDone = identityAnswered(state.identity, booked);
  const ready = identityDone && progress.complete;

  useEffect(() => { bodyRef.current?.scrollTo({ top: 0 }); }, [step]);
  // A step can disappear when the category stops being electric.
  useEffect(() => { if (!steps.includes(step)) setStep("review"); }, [steps, step]);

  const update = (fn: (prev: ChecklistState) => ChecklistState) => { setDirty(true); setState((prev) => dropElectricAnswers(fn(prev))); };
  const setIdentity = (patch: Partial<ChecklistState["identity"]>) => update((prev) => ({ ...prev, identity: { ...prev.identity, ...patch } }));
  const labelOf = (id: string) => (id === "identity" ? "Identity" : id === "review" ? "Review" : sectionShort(sections.find((s) => s.id === id)!));
  const itemOf = (itemId: string) => sections.flatMap((s) => s.items.map((i) => ({ ...i, section: s }))).find((i) => i.id === itemId);

  const rate = (itemId: string, result: ItemResult) => {
    const issues = state.issues[itemId] ?? [];
    if (result === "pass" && issues.length > 0) {
      // A toast can't be clicked behind this full-screen form, so the browser's own question is used.
      if (!window.confirm(`Passing this item removes ${issues.length === 1 ? "the issue" : `the ${issues.length} issues`} reported under it. Carry on?`)) return;
      update((prev) => {
        const next = { ...prev.issues }; delete next[itemId];
        return { ...prev, results: { ...prev.results, [itemId]: "pass" }, issues: next };
      });
      return;
    }
    update((prev) => ({ ...prev, results: { ...prev.results, [itemId]: result } }));
    if (result !== "pass" && issues.length === 0) setSheet({ itemId, index: null });
  };

  const saveIssue = (issue: IssueEntry, another: boolean) => {
    if (!sheet) return;
    const { itemId, index } = sheet;
    update((prev) => {
      const list = [...(prev.issues[itemId] ?? [])];
      if (index == null) list.push(issue); else list[index] = issue;
      return { ...prev, issues: { ...prev.issues, [itemId]: list } };
    });
    if (!another) setSheet(null);
  };

  const close = () => {
    if (!dirty || window.confirm("Leave without saving? The answers on this checklist will be lost. Use Save & exit to keep them.")) onClose();
  };

  const sheetItem = sheet ? itemOf(sheet.itemId) : null;
  const sheetSeverity: Severity = sheet && state.results[sheet.itemId] === "fail" ? "fail" : "advisory";
  const prev = stepIndex > 0 ? steps[stepIndex - 1] : null;
  const next = stepIndex < steps.length - 1 ? steps[stepIndex + 1] : null;
  const busy = submitting || savingDraft;

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o && !busy) close(); }}>
      <DialogContent
        onInteractOutside={(e) => e.preventDefault()}
        className="flex h-[100dvh] max-h-[100dvh] w-full max-w-none flex-col gap-0 rounded-none bg-muted p-0 sm:h-[92dvh] sm:max-w-2xl sm:rounded-xl [&>button]:hidden"
      >
        <header className="flex items-center gap-2 border-b bg-card px-2 py-2">
          <Button variant="ghost" className="h-12 w-12 shrink-0 p-0" aria-label="Close inspection" onClick={close} disabled={busy}><X className="h-5 w-5" /></Button>
          <div className="min-w-0 flex-1">
            <DialogTitle className="text-lg">Inspection</DialogTitle>
            <DialogDescription className="truncate">{[bikeLabel, bay && `Bay ${bay}`].filter(Boolean).join(" · ")}</DialogDescription>
          </div>
          <Button variant="ghost" className="h-12 shrink-0 font-semibold text-primary" onClick={() => onSaveDraft(state)} disabled={busy} aria-busy={savingDraft}>
            {savingDraft && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save &amp; exit
          </Button>
        </header>

        <div className="space-y-3 border-b bg-card px-4 py-3">
          <div className="flex items-baseline justify-between gap-2 text-sm">
            <p><strong>{progress.done} of {progress.total}</strong> <span className="text-muted-foreground">checked</span></p>
            <p className="text-muted-foreground">{summary.count === 0 ? "No issues" : `${summary.count} issue${summary.count === 1 ? "" : "s"}${showLabour ? ` · ${gbp(summary.total)}` : ""}`}</p>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="Items checked" aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.done}>
            <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${progress.total ? (progress.done / progress.total) * 100 : 0}%` }} />
          </div>
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1" role="tablist" aria-label="Checklist sections">
            {steps.map((id) => {
              const section = sections.find((s) => s.id === id);
              const p = section ? sectionProgress(section, state.results) : null;
              const done = id === "identity" ? identityDone : id === "review" ? false : !!p?.complete;
              const active = id === step;
              return (
                <button key={id} type="button" role="tab" aria-selected={active} onClick={() => setStep(id)}
                  className={cn("inline-flex min-h-11 shrink-0 items-center gap-1 rounded-full border px-4 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    active ? "border-primary bg-primary font-semibold text-primary-foreground" : "bg-card")}>
                  {done && !active && <Check className="h-4 w-4" aria-label="Done" />}
                  {labelOf(id)}{active && p ? ` ${p.done}/${p.total}` : ""}
                </button>
              );
            })}
          </div>
        </div>

        <div ref={bodyRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4">
          {resumed && !dirty && (
            <p className="rounded-lg bg-secondary px-3 py-2 text-sm">
              Picked up from where {resumed.savedBy || "a mechanic"} left it on {formatWorkshopDateTime(resumed.savedAt)}. Photos need adding again.
            </p>
          )}
          {step !== "identity" && (
            <p className="rounded-lg bg-secondary px-3 py-2 text-sm">
              {[state.bikeType || "No category chosen", state.identity.frameSize.trim() ? `size ${state.identity.frameSize.trim()}` : null,
                state.bikeType ? "repair list filtered" : null].filter(Boolean).join(" · ")}
            </p>
          )}

          {step === "identity" && (
            <section className="space-y-4 rounded-xl border bg-card p-4" aria-label="Bike identity">
              <div>
                <h2 className="text-xl font-semibold">Is this the bike that was booked?</h2>
                <p className="mt-1 break-words text-muted-foreground">
                  Booked: <span className="font-medium text-foreground">{booked.brand || "—"} {booked.model || "—"}</span>
                  {" · "}size <span className="font-medium text-foreground">{booked.frameSize || "not given"}</span>
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Button variant={state.identity.result === "match" ? "default" : "outline"} className="h-14" aria-pressed={state.identity.result === "match"} onClick={() => setIdentity({ result: "match" })}>
                  <Check className="mr-2 h-5 w-5" />Matches
                </Button>
                <Button variant={state.identity.result === "mismatch" ? "destructive" : "outline"} className="h-14" aria-pressed={state.identity.result === "mismatch"} onClick={() => setIdentity({ result: "mismatch" })}>
                  <X className="mr-2 h-5 w-5" />Doesn't match
                </Button>
              </div>
              {state.identity.result === "mismatch" && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div><Label htmlFor="identity-brand">Actual brand</Label><Input id="identity-brand" className="h-12" value={state.identity.brand} onChange={(e) => setIdentity({ brand: e.target.value })} /></div>
                  <div><Label htmlFor="identity-model">Actual model</Label><Input id="identity-model" className="h-12" value={state.identity.model} onChange={(e) => setIdentity({ model: e.target.value })} /></div>
                </div>
              )}
              <div>
                <Label htmlFor="identity-size">Frame size found on the bike</Label>
                <Input id="identity-size" className="h-12" maxLength={30} placeholder="e.g. 56cm or M" value={state.identity.frameSize} onChange={(e) => setIdentity({ frameSize: e.target.value })} />
              </div>
              {state.identity.result === "mismatch" && (
                <div>
                  <Label htmlFor="identity-notes">Note (optional)</Label>
                  <Textarea id="identity-notes" rows={2} value={state.identity.notes} onChange={(e) => setIdentity({ notes: e.target.value })} />
                  <p className="mt-1 text-sm text-muted-foreground">Recorded for an admin to review. The booking itself is left unchanged.</p>
                </div>
              )}
              <div className="space-y-1 border-t pt-4">
                <Label>Bike category</Label>
                <BikeCategoryPicker value={state.bikeType} onChange={(v) => update((p) => ({ ...p, bikeType: v }))} placeholder="Choose bike category…" buttonClassName="h-12" />
                <p className="text-sm text-muted-foreground">Needed before an issue can be reported. It filters the repair list to matching labour times.</p>
              </div>
            </section>
          )}

          {current && (
            <>
              <section className="overflow-hidden rounded-xl border bg-card" aria-label={current.title}>
                <header className="flex items-center justify-between gap-3 border-b p-4">
                  <h2 className="text-xl font-semibold">{current.title}</h2>
                  <Button variant="outline" className="h-12 shrink-0" disabled={sectionProgress(current, state.results).complete}
                    onClick={() => update((p) => ({ ...p, results: passTheRest(current, p.results) }))}>
                    Pass the rest
                  </Button>
                </header>
                <ul className="divide-y">
                  {current.items.map((item) => {
                    const result = state.results[item.id];
                    const issues = state.issues[item.id] ?? [];
                    return (
                      <li key={item.id} className="space-y-3 p-4">
                        <div className="flex items-center gap-3">
                          <p className="min-w-0 flex-1 text-base">{item.label}</p>
                          <div className="flex shrink-0 gap-2" role="group" aria-label={item.label}>
                            {RESULT_BUTTONS.map((b) => (
                              <button key={b.value} type="button" aria-label={b.label} aria-pressed={result === b.value} onClick={() => rate(item.id, b.value)}
                                className={cn("inline-flex h-12 w-12 items-center justify-center rounded-xl border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                                  result === b.value ? b.on : "bg-card text-muted-foreground hover:bg-muted")}>
                                {b.glyph}
                              </button>
                            ))}
                          </div>
                        </div>
                        {issues.map((issue, index) => {
                          return (
                            <div key={index} className={cn("flex items-center gap-2 rounded-xl border p-3", result === "fail" ? "border-destructive/40 bg-destructive/5" : "border-status-waiting/50 bg-status-waiting/10")}>
                              <div className="min-w-0 flex-1">
                                <p className="break-words font-semibold">{issue.description}</p>
                                <p className="text-sm text-muted-foreground">
                                  {[issuePriceLabel(issue, showLabour), issue.repairMinutes != null ? formatRepairMinutes(issue.repairMinutes) : null,
                                    issue.photos?.length ? `${issue.photos.length} photo${issue.photos.length === 1 ? "" : "s"}` : null,
                                    !issue.repairId ? "no repair picked" : null].filter(Boolean).join(" · ")}
                                </p>
                              </div>
                              <Button variant="ghost" className="h-12 shrink-0 font-semibold text-primary" onClick={() => setSheet({ itemId: item.id, index })}>Edit</Button>
                            </div>
                          );
                        })}
                        {(result === "advisory" || result === "fail") && (
                          <div className="flex flex-wrap items-center gap-2">
                            <Input aria-label={`Note for ${item.label}`} placeholder="Note (optional)" className="h-11 min-w-[10rem] flex-1" value={state.comments[item.id] ?? ""}
                              onChange={(e) => update((p) => ({ ...p, comments: { ...p.comments, [item.id]: e.target.value } }))} />
                            <Button variant="outline" className="h-11" onClick={() => setSheet({ itemId: item.id, index: null })}>
                              {issues.length ? "+ Another issue" : "+ Add issue"}
                            </Button>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
              <p className="text-sm text-muted-foreground">Tap ! or ✕ to open the issue form for that item.</p>
            </>
          )}

          {step === "review" && (
            <section className="space-y-4 rounded-xl border bg-card p-4" aria-label="Review">
              <h2 className="text-xl font-semibold">Review and submit</h2>
              {!ready && (
                <div role="alert" className="space-y-2 rounded-lg border border-status-waiting/50 bg-status-waiting/10 p-3">
                  <p className="flex items-center gap-2 font-medium"><AlertTriangle className="h-4 w-4 shrink-0" />Still to do</p>
                  <ul className="space-y-1">
                    {!identityDone && <li><button type="button" className="min-h-11 text-left underline" onClick={() => setStep("identity")}>Identity: confirm the bike and its frame size</button></li>}
                    {sections.filter((s) => !sectionProgress(s, state.results).complete).map((s) => {
                      const p = sectionProgress(s, state.results);
                      return <li key={s.id}><button type="button" className="min-h-11 text-left underline" onClick={() => setStep(s.id)}>{s.title}: {p.total - p.done} left to check</button></li>;
                    })}
                  </ul>
                </div>
              )}
              {summary.count > 0 && !state.bikeType && (
                <p role="alert" className="text-sm font-medium text-destructive">Choose the bike category on the Identity step before reporting issues.</p>
              )}
              <div>
                <p className="font-medium">{summary.count === 0 ? "No issues found" : `${summary.count} issue${summary.count === 1 ? "" : "s"} to report${showLabour ? ` · ${gbp(summary.total)}` : ""}`}</p>
                <ul className="mt-2 space-y-2">
                  {sections.flatMap((s) => s.items).flatMap((item) => (state.issues[item.id] ?? []).filter((i) => i.description.trim()).map((issue, index) => {
                    return (
                      <li key={`${item.id}-${index}`} className="flex items-start justify-between gap-3 rounded-lg border p-3">
                        <div className="min-w-0">
                          <p className="break-words font-medium">{issue.description}</p>
                          <p className="text-sm text-muted-foreground">{item.label} · {state.results[item.id] === "fail" ? "Fail" : "Advisory"}</p>
                        </div>
                        <p className="shrink-0 tabular-nums">{issuePriceLabel(issue, showLabour)}</p>
                      </li>
                    );
                  }))}
                </ul>
              </div>
              <div>
                <Label htmlFor="checklist-notes">General notes</Label>
                <Textarea id="checklist-notes" className="min-h-20" placeholder="Anything else worth recording about this bike…" value={state.generalNotes}
                  onChange={(e) => update((p) => ({ ...p, generalNotes: e.target.value }))} />
              </div>
            </section>
          )}
        </div>

        <footer className="flex gap-2 border-t bg-card px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          {prev && (
            <Button variant="outline" className="h-14 shrink-0" onClick={() => setStep(prev)} disabled={busy}>
              <ChevronLeft className="mr-1 h-4 w-4" />{labelOf(prev)}
            </Button>
          )}
          {next ? (
            <Button className="h-14 min-w-0 flex-1" onClick={() => setStep(next)} disabled={busy}>
              <span className="truncate">Next: {labelOf(next)}</span><ChevronRight className="ml-1 h-4 w-4 shrink-0" />
            </Button>
          ) : (
            <Button className="h-14 min-w-0 flex-1" variant={summary.count > 0 ? "destructive" : "default"} onClick={() => onSubmit(state)}
              disabled={busy || !ready || (summary.count > 0 && !state.bikeType)} aria-busy={submitting}>
              {submitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {summary.count > 0 ? `Submit ${summary.count} issue${summary.count === 1 ? "" : "s"}` : "Complete — no issues"}
            </Button>
          )}
        </footer>

        <IssueSheet
          open={!!sheet}
          context={sheetItem ? `${sectionShort(sheetItem.section)} · ${sheetItem.label}` : ""}
          value={sheet && sheet.index != null ? state.issues[sheet.itemId]?.[sheet.index] ?? null : null}
          bikeType={state.bikeType}
          onBikeType={(v) => update((p) => ({ ...p, bikeType: v }))}
          severity={sheetSeverity}
          onSeverity={(s) => sheet && update((p) => ({ ...p, results: { ...p.results, [sheet.itemId]: s } }))}
          canPickParts={canPickParts}
          showLabour={showLabour}
          onSave={saveIssue}
          onRemove={sheet && sheet.index != null ? () => {
            const { itemId, index } = sheet;
            update((p) => ({ ...p, issues: { ...p.issues, [itemId]: (p.issues[itemId] ?? []).filter((_, i) => i !== index) } }));
            setSheet(null);
          } : undefined}
          onClose={() => setSheet(null)}
        />
      </DialogContent>
    </Dialog>
  );
}
