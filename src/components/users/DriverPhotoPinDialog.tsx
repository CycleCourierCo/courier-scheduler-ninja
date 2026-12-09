import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { TableError } from "@/components/ui/table-states";
import { isPhotoPin } from "@/lib/driverPhotos";
import { formatWorkshopDateTime } from "@/lib/workshopDates";
import { randomPin } from "@/lib/randomPin";
import { clearDriverPin, driverPinStatus, setDriverPin } from "@/services/driverPhotoService";


/** Admin: give a driver the PIN they use on the no-login photo page. */
export default function DriverPhotoPinDialog({ driver, onClose }: { driver: { id: string; name: string } | null; onClose: () => void }) {
  return (
    <Dialog open={!!driver} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="sm:max-w-md">
        {driver && <PinBody key={driver.id} driver={driver} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

function PinBody({ driver, onClose }: { driver: { id: string; name: string }; onClose: () => void }) {
  const queryClient = useQueryClient();
  const key = ["driver-photo-pin", driver.id];
  const status = useQuery({ queryKey: key, queryFn: () => driverPinStatus(driver.id) });
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [savedPin, setSavedPin] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: () => setDriverPin(driver.id, pin),
    onSuccess: (res) => {
      if (res.taken) { setError("Another driver already has that PIN. Choose a different one."); return; }
      setSavedPin(pin); setPin(""); setError(null); setCopied(false);
      queryClient.invalidateQueries({ queryKey: key });
    },
    onError: (e: Error) => setError(e.message),
  });
  const clear = useMutation({
    mutationFn: () => clearDriverPin(driver.id),
    onSuccess: () => { setSavedPin(null); queryClient.invalidateQueries({ queryKey: key }); toast.success(`Photo PIN removed for ${driver.name}`); },
    onError: (e: Error) => setError(e.message),
  });
  const busy = save.isPending || clear.isPending;
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    if (!savedPin) return;
    try { await navigator.clipboard.writeText(savedPin); setCopied(true); }
    catch { toast.error("Couldn't copy. Write the PIN down instead."); }
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isPhotoPin(pin)) { setError("A PIN is six digits."); return; }
    save.mutate();
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle className="pr-8 leading-snug">Photo PIN — {driver.name}</DialogTitle>
        <DialogDescription>
          The driver types this on the driver photos page instead of signing in. It can't be shown again after you close this.
        </DialogDescription>
      </DialogHeader>

      {status.isPending ? (
        <Skeleton className="h-24 w-full" />
      ) : status.isError ? (
        <TableError message="The PIN status didn't load." onRetry={() => status.refetch()} retrying={status.isFetching} />
      ) : (
        savedPin ? (
        <div className="space-y-4">
          <div role="status" className="rounded-md bg-muted/50 px-4 py-5 text-center">
            <p className="text-sm text-muted-foreground">PIN saved. Give this to {driver.name} now:</p>
            <p className="mt-2 pl-[0.3em] font-mono text-4xl font-semibold tracking-[0.3em]">{savedPin}</p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Button type="button" variant="outline" className="h-12" onClick={copy}>
              {copied ? <Check className="mr-2 h-4 w-4" /> : <Copy className="mr-2 h-4 w-4" />}{copied ? "Copied" : "Copy PIN"}
            </Button>
            <Button type="button" className="h-12" onClick={onClose}>Done</Button>
          </div>
          <button type="button" className="mx-auto block min-h-11 px-2 text-sm underline underline-offset-4" onClick={() => setSavedPin(null)}>
            Set a different PIN
          </button>
        </div>
        ) : (
        <form onSubmit={submit} className="space-y-4">
          <p className="text-sm text-muted-foreground">
            {status.data.has_pin ? `A PIN was set on ${formatWorkshopDateTime(status.data.updated_at)}. Saving a new one replaces it.` : "No PIN set yet."}
          </p>
          <div className="space-y-2">
            <Label htmlFor="photo-pin">{status.data.has_pin ? "New PIN" : "PIN"}</Label>
            <div className="flex gap-2">
              <Input id="photo-pin" inputMode="numeric" autoComplete="off" maxLength={6} value={pin} placeholder="6 digits"
                className="h-12 min-w-0 flex-1 font-mono text-lg tracking-widest"
                onChange={(e) => { setPin(e.target.value.replace(/\D/g, "").slice(0, 6)); setError(null); }} aria-invalid={!!error} />
              <Button type="button" variant="outline" className="h-12 shrink-0" onClick={() => { setPin(randomPin()); setError(null); }} disabled={busy}>Generate</Button>
            </div>
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Button type="button" variant="outline" className="h-12" onClick={onClose} disabled={busy}>Cancel</Button>
            <Button type="submit" className="h-12" disabled={busy || !pin}>
              {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{save.isPending ? "Saving…" : "Save PIN"}
            </Button>
          </div>
          {status.data.has_pin && (
            <Button type="button" variant="ghost" className="h-11 w-full text-destructive" onClick={() => clear.mutate()} disabled={busy}>
              {clear.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Remove PIN
            </Button>
          )}
        </form>
        )
      )}
    </>
  );
}
