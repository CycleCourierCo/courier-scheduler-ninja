import { useQuery } from "@tanstack/react-query";
import { listFailRules } from "@/services/failedVisitService";
import { rulesFor } from "@/lib/driverApp/failedVisit";
import React, { useRef, useState } from "react";
import { format, isValid, parseISO } from "date-fns";
import { AlertCircle, ImagePlus, Loader2, Pencil, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { Order } from "@/types/order";
import { toPublicFileUrl } from "@/lib/publicFileUrl";
import {
  canChangeToFailed, canMarkFailedWithoutStep, DEFAULT_FAILED_COLLECTION_REASON, editableSteps,
  MAX_FAILED_REASON_LENGTH, MAX_STEP_PHOTOS, type EditableStep, type TrackingEditAction,
} from "@/lib/trackingEdit";
import { editTrackingStep, markCollectionFailed, uploadTrackingPhoto } from "@/services/trackingEditService";

interface Props {
  order: Order;
  onUpdate: () => void;
}

type Pending =
  | { kind: "remove_step"; step: EditableStep }
  | { kind: "remove_photo"; step: EditableStep; url: string }
  | { kind: "remove_signature"; step: EditableStep };

const when = (iso: string) => {
  const d = parseISO(iso);
  return isValid(d) ? format(d, "d MMM yyyy, HH:mm") : iso;
};

const TrackingStepEditor: React.FC<Props> = ({ order, onUpdate }) => {
  const [open, setOpen] = useState(false);
  const [events, setEvents] = useState<unknown>(order.trackingEvents);
  const [busy, setBusy] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  /** The collected step being changed to failed; null step = booking marked collected with no step. */
  const [failing, setFailing] = useState<{ step: EditableStep | null } | null>(null);
  const [reason, setReason] = useState(DEFAULT_FAILED_COLLECTION_REASON);
  const [reasonCode, setReasonCode] = useState("");
  // The same list of reasons the drivers pick from.
  const failReasons = useQuery({ queryKey: ["failed-visit-rules"], queryFn: listFailRules, staleTime: 30 * 60_000, enabled: !!failing });
  const [changed, setChanged] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const fileTarget = useRef<{ step: EditableStep; replace?: string } | null>(null);

  const steps = editableSteps(events);
  // Once changed here, the booking is no longer collected, whatever the page still holds.
  const collectionState = changed ? { ...order, orderCollected: false, status: "sender_availability_pending" } : order;
  const showMarkFailed = canMarkFailedWithoutStep(steps, collectionState);

  const startFailing = (step: EditableStep | null) => {
    setReason(DEFAULT_FAILED_COLLECTION_REASON);
    setReasonCode("");
    setFailing({ step });
  };

  const confirmFailed = async () => {
    const target = failing;
    setFailing(null);
    if (!target) return;
    const key = target.step ? `${target.step.index}:failed` : "failed";
    setBusy(key);
    try {
      setEvents(await markCollectionFailed(order.id, target.step, reason, reasonCode));
      setChanged(true);
      toast.success("Changed to collection failed. The booking is waiting for new dates.");
      onUpdate();
    } catch (e) {
      toast.error((e as Error).message, { duration: Infinity, closeButton: true });
    } finally {
      setBusy(null);
    }
  };

  const openDialog = () => {
    setEvents(order.trackingEvents);
    setChanged(false);
    setOpen(true);
  };

  const run = async (
    key: string,
    step: EditableStep,
    action: TrackingEditAction,
    urls: { url?: string; newUrl?: string },
    done: string,
  ) => {
    setBusy(key);
    try {
      setEvents(await editTrackingStep(order.id, step, action, urls));
      toast.success(done);
      onUpdate();
    } catch (e) {
      toast.error((e as Error).message, { duration: Infinity, closeButton: true });
    } finally {
      setBusy(null);
    }
  };

  const pickFile = (step: EditableStep, replace?: string) => {
    fileTarget.current = { step, replace };
    fileInput.current?.click();
  };

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    const target = fileTarget.current;
    if (!file || !target) return;
    const key = `${target.step.index}:${target.replace ?? "add"}`;
    setBusy(key);
    let newUrl: string;
    try {
      newUrl = await uploadTrackingPhoto(order.id, file);
    } catch (err) {
      setBusy(null);
      toast.error((err as Error).message, { duration: Infinity, closeButton: true });
      return;
    }
    await run(
      key,
      target.step,
      target.replace ? "replace_photo" : "add_photo",
      { url: target.replace, newUrl },
      target.replace ? "Picture changed" : "Picture added",
    );
  };

  const confirm = async () => {
    const p = pending;
    setPending(null);
    if (!p) return;
    if (p.kind === "remove_step") await run(`${p.step.index}:step`, p.step, "remove_step", {}, "Step removed from the tracking");
    else if (p.kind === "remove_photo") await run(`${p.step.index}:${p.url}`, p.step, "remove_photo", { url: p.url }, "Picture removed");
    else await run(`${p.step.index}:signature`, p.step, "remove_signature", {}, "Signature removed");
  };

  const label = (step: EditableStep) => `${step.title}, ${when(step.timestamp)}`;

  return (
    <>
      <Button variant="outline" size="sm" onClick={openDialog} className="gap-1">
        <Pencil className="h-3.5 w-3.5" />
        Edit tracking
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Edit tracking</DialogTitle>
            <DialogDescription>
              Remove a wrong step, change a collection to failed, or remove, change or add its pictures. Customers see the change straight away, and
              every change is noted on the booking.
            </DialogDescription>
          </DialogHeader>

          <input ref={fileInput} type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-hidden onChange={onFile} />

          {showMarkFailed && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-muted p-3">
              <p className="min-w-0 flex-1 text-sm">
                This booking is marked as collected. If the bike was not collected, change it to failed.
              </p>
              <Button variant="outline" size="sm" className="gap-1 text-destructive" disabled={!!busy} onClick={() => startFailing(null)}>
                {busy === "failed" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <AlertCircle className="h-3.5 w-3.5" />}
                Change to failed
              </Button>
            </div>
          )}

          {steps.length === 0 ? (
            <p className="rounded-md border bg-muted p-4 text-sm text-muted-foreground">
              This booking has no driver steps to edit yet.
            </p>
          ) : (
            <ul className="space-y-4" aria-busy={!!busy}>
              {steps.map((step) => (
                <li key={`${step.index}-${step.timestamp}`} className="rounded-md border p-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="break-words font-bold">{step.title}</p>
                      <p className="data-text text-xs text-muted-foreground">{when(step.timestamp)}</p>
                      {step.description && <p className="break-words text-sm">{step.description}</p>}
                    </div>
                    <div className="flex flex-wrap justify-end gap-2">
                    {canChangeToFailed(step, collectionState) && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="gap-1 text-destructive"
                        disabled={!!busy}
                        aria-label={`Change to failed ${label(step)}`}
                        onClick={() => startFailing(step)}
                      >
                        {busy === `${step.index}:failed` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <AlertCircle className="h-3.5 w-3.5" />}
                        Change to failed
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      size="sm"
                      className="gap-1 text-destructive"
                      disabled={!!busy}
                      aria-label={`Remove step ${label(step)}`}
                      onClick={() => setPending({ kind: "remove_step", step })}
                    >
                      {busy === `${step.index}:step` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                      Remove step
                    </Button>
                    </div>
                  </div>

                  <p className="mb-2 mt-3 text-sm font-medium">Pictures</p>
                  <div className="flex flex-wrap gap-3">
                    {step.podUrls.map((url, i) => (
                      <div key={url} className="w-28">
                        <a href={toPublicFileUrl(url)} target="_blank" rel="noopener noreferrer" className="block overflow-hidden rounded-md border bg-muted">
                          <img src={toPublicFileUrl(url)} alt={`Picture ${i + 1} of ${label(step)}`} className="h-28 w-28 object-cover" />
                        </a>
                        <div className="mt-1 grid gap-1">
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-8 gap-1 px-2"
                            disabled={!!busy}
                            aria-label={`Change picture ${i + 1} of ${label(step)}`}
                            onClick={() => pickFile(step, url)}
                          >
                            {busy === `${step.index}:${url}` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                            Change
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-8 gap-1 px-2 text-destructive"
                            disabled={!!busy}
                            aria-label={`Remove picture ${i + 1} of ${label(step)}`}
                            onClick={() => setPending({ kind: "remove_photo", step, url })}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Remove
                          </Button>
                        </div>
                      </div>
                    ))}
                    {step.podUrls.length < MAX_STEP_PHOTOS && (
                      <Button
                        variant="outline"
                        className="h-28 w-28 flex-col gap-1 whitespace-normal"
                        disabled={!!busy}
                        aria-label={`Add a picture to ${label(step)}`}
                        onClick={() => pickFile(step)}
                      >
                        {busy === `${step.index}:add` ? <Loader2 className="h-5 w-5 animate-spin" /> : <ImagePlus className="h-5 w-5" />}
                        Add picture
                      </Button>
                    )}
                  </div>

                  {step.signatureUrl && (
                    <>
                      <p className="mb-2 mt-3 text-sm font-medium">Signature</p>
                      <div className="w-28">
                        <a href={toPublicFileUrl(step.signatureUrl)} target="_blank" rel="noopener noreferrer" className="block overflow-hidden rounded-md border bg-muted">
                          <img src={toPublicFileUrl(step.signatureUrl)} alt={`Signature for ${label(step)}`} className="h-28 w-28 object-cover" />
                        </a>
                        <Button
                          variant="outline"
                          size="sm"
                          className="mt-1 h-8 w-full gap-1 px-2 text-destructive"
                          disabled={!!busy}
                          aria-label={`Remove signature for ${label(step)}`}
                          onClick={() => setPending({ kind: "remove_signature", step })}
                        >
                          {busy === `${step.index}:signature` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                          Remove
                        </Button>
                      </div>
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!pending} onOpenChange={(o) => !o && setPending(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {pending?.kind === "remove_step" ? "Remove this step?" : pending?.kind === "remove_photo" ? "Remove this picture?" : "Remove this signature?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {pending && (
                pending.kind === "remove_step"
                  ? `"${label(pending.step)}" and its pictures will no longer show on the tracking. The booking's status stays as it is.`
                  : `It will no longer show on "${label(pending.step)}".`
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction onClick={confirm}>Remove</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!failing} onOpenChange={(o) => !o && setFailing(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Change this collection to failed?</AlertDialogTitle>
            <AlertDialogDescription>
              The tracking will show "Collection failed"{failing?.step ? " in place of this step, keeping its pictures" : ""}. The
              booking goes back to waiting for dates, its collection date and driver job are cleared, and any bay or van
              place is released. Nothing is sent to the customer.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-2">
            <Label htmlFor="failed-why">Why it failed (office only)</Label>
            <select id="failed-why" value={reasonCode} onChange={(e) => setReasonCode(e.target.value)} disabled={failReasons.isPending}
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
              <option value="">{failReasons.isPending ? "Loading reasons…" : failReasons.isError ? "Reasons didn't load: not recorded" : "Not recorded"}</option>
              {rulesFor(failReasons.data, { type: "pickup" }).map((r) => <option key={r.reason_code} value={r.reason_code}>{r.label}</option>)}
            </select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="failed-reason">Wording shown on the tracking</Label>
            <Textarea
              id="failed-reason"
              value={reason}
              maxLength={MAX_FAILED_REASON_LENGTH}
              rows={2}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep as collected</AlertDialogCancel>
            <AlertDialogAction onClick={confirmFailed}>Change to failed</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
};

export default TrackingStepEditor;
