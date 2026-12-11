import React, { useId, useState } from "react";
import { Briefcase, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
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
import AddressSearchInput, { type SelectedAddress } from "@/components/address/AddressSearchInput";
import { hasWorkAddress, type AltLocation } from "@/lib/altLocation";
import {
  DEFAULT_WORK_HOURS,
  MAX_WORK_DATES,
  missingAvailabilityDates,
  workAddressError,
  workAddressFormFrom,
  type WorkAddressForm,
  type WorkDateRow,
} from "@/lib/workAddressEdit";
import { removeWorkAddress, saveWorkAddress, type WorkAddressSide } from "@/services/workAddressService";

interface Props {
  orderId: string;
  side: WorkAddressSide;
  alt?: AltLocation | null;
  /** Dates the customer offered for this side, to add in one go. */
  offeredDates?: unknown;
  onUpdate: () => void;
}

const WorkAddressEditor: React.FC<Props> = ({ orderId, side, alt, offeredDates, onUpdate }) => {
  const uid = useId();
  const exists = hasWorkAddress(alt);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<WorkAddressForm>(() => workAddressFormFrom(alt));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"save" | "remove" | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);

  const what = side === "sender" ? "collection" : "delivery";
  const missing = missingAvailabilityDates(form.rows, offeredDates);

  const openDialog = () => {
    setForm(workAddressFormFrom(alt));
    setError(null);
    setOpen(true);
  };

  // Typing a different address makes the saved map position wrong, so it is looked up again on save.
  const setAddress = (patch: Partial<Pick<WorkAddressForm, "street" | "city" | "state" | "zipCode">>) =>
    setForm((f) => ({ ...f, ...patch, lat: null, lon: null }));

  const onSearched = (a: SelectedAddress) =>
    setForm((f) => ({
      ...f,
      street: a.street,
      city: a.city,
      state: a.state,
      zipCode: a.zipCode,
      lat: typeof a.lat === "number" ? a.lat : null,
      lon: typeof a.lon === "number" ? a.lon : null,
    }));

  const setRow = (index: number, patch: Partial<WorkDateRow>) =>
    setForm((f) => ({ ...f, rows: f.rows.map((r, i) => (i === index ? { ...r, ...patch } : r)) }));

  const addRows = (dates: string[]) =>
    setForm((f) => {
      const hours = f.rows[0] ? { start: f.rows[0].start, end: f.rows[0].end } : DEFAULT_WORK_HOURS;
      return { ...f, rows: [...f.rows, ...dates.map((date) => ({ date, ...hours }))].slice(0, MAX_WORK_DATES) };
    });

  const save = async () => {
    const problem = workAddressError(form);
    setError(problem);
    if (problem) return;
    setBusy("save");
    try {
      await saveWorkAddress(orderId, side, form);
      toast.success("Work address saved");
      setOpen(false);
      onUpdate();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    setConfirmRemove(false);
    setBusy("remove");
    try {
      await removeWorkAddress(orderId, side);
      toast.success("Work address removed");
      setOpen(false);
      onUpdate();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <Button variant="outline" size="sm" onClick={openDialog} className="gap-1">
        {exists ? <Pencil className="h-3.5 w-3.5" /> : <Briefcase className="h-3.5 w-3.5" />}
        {exists ? "Edit work address" : "Add work address"}
      </Button>

      <Dialog open={open} onOpenChange={(next) => !busy && setOpen(next)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{exists ? "Edit" : "Add"} {what} work address</DialogTitle>
            <DialogDescription>
              The planner uses this address only on the dates and hours listed below. At any other time the home
              address is used. Every change is noted on the booking.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-5">
            <AddressSearchInput onSelect={onSearched} showManualEntry={false} label="Search work address" />

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Label htmlFor={`${uid}-street`} className="mb-1 block text-sm">Work address line</Label>
                <Input
                  id={`${uid}-street`}
                  value={form.street}
                  maxLength={200}
                  placeholder="Company name, street"
                  onChange={(e) => setAddress({ street: e.target.value })}
                />
              </div>
              <div>
                <Label htmlFor={`${uid}-city`} className="mb-1 block text-sm">Town / city</Label>
                <Input id={`${uid}-city`} value={form.city} maxLength={100} onChange={(e) => setAddress({ city: e.target.value })} />
              </div>
              <div>
                <Label htmlFor={`${uid}-county`} className="mb-1 block text-sm">County</Label>
                <Input id={`${uid}-county`} value={form.state} maxLength={100} onChange={(e) => setAddress({ state: e.target.value })} />
              </div>
              <div>
                <Label htmlFor={`${uid}-postcode`} className="mb-1 block text-sm">Postcode</Label>
                <Input
                  id={`${uid}-postcode`}
                  value={form.zipCode}
                  maxLength={12}
                  placeholder="e.g. B10 0AD"
                  onChange={(e) => setAddress({ zipCode: e.target.value })}
                />
              </div>
            </div>

            <fieldset className="space-y-3">
              <legend className="text-sm font-bold">Dates and hours at work</legend>
              {form.rows.length === 0 ? (
                <p className="rounded-md border bg-muted p-3 text-sm text-muted-foreground">
                  No dates yet. Without a date the address shows on the booking, but the planner keeps using home.
                </p>
              ) : (
                <ul className="space-y-2">
                  {form.rows.map((row, index) => (
                    <li key={index} className="flex flex-wrap items-end gap-2 rounded-md border p-3">
                      <div>
                        <Label htmlFor={`${uid}-date-${index}`} className="mb-1 block text-xs">Date</Label>
                        <Input
                          id={`${uid}-date-${index}`}
                          type="date"
                          className="w-40"
                          value={row.date}
                          onChange={(e) => setRow(index, { date: e.target.value })}
                        />
                      </div>
                      <div>
                        <Label htmlFor={`${uid}-start-${index}`} className="mb-1 block text-xs">From</Label>
                        <Input
                          id={`${uid}-start-${index}`}
                          type="time"
                          className="w-28"
                          value={row.start}
                          onChange={(e) => setRow(index, { start: e.target.value })}
                        />
                      </div>
                      <div>
                        <Label htmlFor={`${uid}-end-${index}`} className="mb-1 block text-xs">To</Label>
                        <Input
                          id={`${uid}-end-${index}`}
                          type="time"
                          className="w-28"
                          value={row.end}
                          onChange={(e) => setRow(index, { end: e.target.value })}
                        />
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="gap-1 text-destructive"
                        aria-label={`Remove date ${row.date || index + 1}`}
                        onClick={() => setForm((f) => ({ ...f, rows: f.rows.filter((_, i) => i !== index) }))}
                      >
                        <Trash2 className="h-4 w-4" />
                        Remove
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="gap-1"
                  disabled={form.rows.length >= MAX_WORK_DATES}
                  onClick={() => addRows([""])}
                >
                  <Plus className="h-4 w-4" />
                  Add date
                </Button>
                {missing.length > 0 && (
                  <Button type="button" variant="outline" size="sm" onClick={() => addRows(missing)}>
                    Add the customer's {missing.length} offered date{missing.length === 1 ? "" : "s"}
                  </Button>
                )}
              </div>
            </fieldset>

            {error && (
              <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
                {error}
              </p>
            )}
          </div>

          <DialogFooter className="gap-2 sm:justify-between">
            {exists ? (
              <Button
                type="button"
                variant="ghost"
                className="gap-1 text-destructive"
                disabled={!!busy}
                onClick={() => setConfirmRemove(true)}
              >
                {busy === "remove" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                Remove work address
              </Button>
            ) : (
              <span />
            )}
            <div className="flex flex-col-reverse gap-2 sm:flex-row">
              <Button type="button" variant="outline" disabled={!!busy} onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="button" disabled={!!busy} onClick={save} className="gap-1">
                {busy === "save" && <Loader2 className="h-4 w-4 animate-spin" />}
                {busy === "save" ? "Saving…" : "Save work address"}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmRemove} onOpenChange={setConfirmRemove}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove the work address?</AlertDialogTitle>
            <AlertDialogDescription>
              The {what} will go back to the home address on every date. The change is noted on the booking.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction onClick={remove}>Remove work address</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
};

export default WorkAddressEditor;
