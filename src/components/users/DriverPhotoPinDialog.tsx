import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { TableError } from "@/components/ui/table-states";
import { isPhotoPin } from "@/lib/driverPhotos";
import { formatWorkshopDateTime } from "@/lib/workshopDates";
import { clearDriverPin, driverPinStatus, setDriverPin } from "@/services/driverPhotoService";

const randomPin = () => String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, "0");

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
      setSavedPin(pin); setPin(""); setError(null);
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

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isPhotoPin(pin)) { setError("A PIN is six digits."); return; }
    save.mutate();
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>Photo PIN — {driver.name}</DialogTitle>
        <DialogDescription>
          The driver types this on the driver photos page instead of signing in. It can't be shown again after you close this.
        </DialogDescription>
      </DialogHeader>

      {status.isPending ? (
        <Skeleton className="h-24 w-full" />
      ) : status.isError ? (
        <TableError message="The PIN status didn't load." onRetry={() => status.refetch()} retrying={status.isFetching} />
      ) : (
        <form onSubmit={submit} className="space-y-4">
          {savedPin ? (
            <div role="status" className="rounded-md bg-muted/50 p-4 text-center">
              <p className="text-sm text-muted-foreground">PIN saved. Give this to {driver.name} now:</p>
              <p className="font-mono text-3xl tracking-[0.3em]">{savedPin}</p>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              {status.data.has_pin ? `A PIN was set on ${formatWorkshopDateTime(status.data.updated_at)}. Saving a new one replaces it.` : "No PIN set yet."}
            </p>
          )}
          <div className="space-y-2">
            <Label htmlFor="photo-pin">{status.data.has_pin || savedPin ? "New PIN" : "PIN"}</Label>
            <div className="flex gap-2">
              <Input id="photo-pin" inputMode="numeric" autoComplete="off" maxLength={6} value={pin} className="font-mono tracking-widest"
                onChange={(e) => { setPin(e.target.value.replace(/\D/g, "").slice(0, 6)); setError(null); }} aria-invalid={!!error} />
              <Button type="button" variant="outline" onClick={() => { setPin(randomPin()); setError(null); }} disabled={busy}>Generate</Button>
            </div>
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          </div>
          <DialogFooter className="gap-2 sm:justify-between">
            {status.data.has_pin ? (
              <Button type="button" variant="ghost" className="text-destructive" onClick={() => clear.mutate()} disabled={busy}>
                {clear.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Remove PIN
              </Button>
            ) : <span />}
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={onClose} disabled={busy}>Close</Button>
              <Button type="submit" disabled={busy || !pin}>
                {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{save.isPending ? "Saving…" : "Save PIN"}
              </Button>
            </div>
          </DialogFooter>
        </form>
      )}
    </>
  );
}
