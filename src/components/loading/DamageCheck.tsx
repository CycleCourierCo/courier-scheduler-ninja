import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Camera, CheckCircle, ImageOff, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAuth } from "@/contexts/AuthContext";
import { damageCheckError, damagePhotoError, MAX_DAMAGE_PHOTOS } from "@/lib/damageCheck";
import { formatWorkshopDateTime } from "@/lib/workshopDates";
import { hasDamageCheck, listDamageChecks, saveDamageCheck } from "@/services/damageCheckService";

type Target = { orderId: string; label: string; bikes?: number };

/**
 * Before a bike goes into a bay: ask for photos of scratches and damage, or a
 * "no damage" confirmation. `ensure` resolves true once a check exists for the
 * order (already recorded, or saved now) and false if the loader cancels.
 */
export function useDamageCheck() {
  const [target, setTarget] = useState<Target | null>(null);
  const resolver = useRef<(v: boolean) => void>();

  const ensure = useCallback(async (t: Target): Promise<boolean> => {
    try {
      if (await hasDamageCheck(t.orderId)) return true;
    } catch {
      // Can't tell whether it was done: ask rather than skip the check.
    }
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
      setTarget(t);
    });
  }, []);

  const close = (v: boolean) => {
    resolver.current?.(v);
    resolver.current = undefined;
    setTarget(null);
  };

  const dialog = (
    <Dialog open={!!target} onOpenChange={(o) => { if (!o) close(false); }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        {target && <DamageCheckForm key={target.orderId} target={target} onDone={() => close(true)} onCancel={() => close(false)} />}
      </DialogContent>
    </Dialog>
  );
  return { ensure, dialog };
}

function DamageCheckForm({ target, onDone, onCancel }: { target: Target; onDone: () => void; onCancel: () => void }) {
  const { userProfile, user } = useAuth();
  const inputRef = useRef<HTMLInputElement>(null);
  const uploaded = useRef(new Map<File, string>());
  const [files, setFiles] = useState<File[]>([]);
  const [noDamage, setNoDamage] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const previews = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files]);
  useEffect(() => () => previews.forEach((u) => URL.revokeObjectURL(u)), [previews]);

  const add = (list: FileList | null) => {
    if (!list?.length) return;
    const next = [...files];
    let problem: string | null = null;
    for (const file of Array.from(list)) {
      problem = damagePhotoError(file, next.length);
      if (problem) break;
      next.push(file);
    }
    setFiles(next);
    if (next.length) setNoDamage(false);
    setError(problem);
    if (inputRef.current) inputRef.current.value = "";
  };

  const blocked = damageCheckError(files.length, noDamage);
  const many = (target.bikes ?? 1) > 1;

  const save = async () => {
    if (blocked || saving) return;
    setSaving(true);
    setError(null);
    try {
      await saveDamageCheck({
        orderId: target.orderId, files, noDamage,
        checkedByName: userProfile?.name || user?.email || null,
        uploaded: uploaded.current,
      });
      onDone();
    } catch (e) {
      setError(e instanceof Error && e.message ? `Couldn't save the damage check: ${e.message}` : "Couldn't save the damage check. Try again.");
      setSaving(false);
    }
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>Check for scratches and damage</DialogTitle>
        <DialogDescription>
          {target.label}. Before {many ? `these ${target.bikes} bikes go` : "this bike goes"} into a bay, photograph any scratches or damage{many ? " on each bike" : ""}.
        </DialogDescription>
      </DialogHeader>

      <div className="space-y-3">
        <input ref={inputRef} type="file" accept="image/*" capture="environment" multiple className="sr-only" aria-label="Take damage photo"
          onChange={(e) => add(e.target.files)} />
        <Button type="button" variant="secondary" className="h-12 w-full" disabled={saving || files.length >= MAX_DAMAGE_PHOTOS}
          onClick={() => inputRef.current?.click()}>
          <Camera className="mr-2 h-4 w-4" />{files.length ? "Take another photo" : "Take photo"}
          <span className="ml-2 tabular-nums text-muted-foreground">{files.length}/{MAX_DAMAGE_PHOTOS}</span>
        </Button>

        {files.length > 0 && (
          <ul className="grid grid-cols-3 gap-2">
            {files.map((file, i) => (
              <li key={previews[i]} className="relative aspect-square overflow-hidden rounded-md border bg-muted">
                <img src={previews[i]} alt={`Damage photo ${i + 1}`} className="h-full w-full object-cover" />
                <button type="button" disabled={saving} aria-label={`Remove damage photo ${i + 1}`}
                  onClick={() => { uploaded.current.delete(file); setFiles(files.filter((f) => f !== file)); }}
                  className="absolute right-1 top-1 flex h-7 w-7 items-center justify-center rounded-full bg-background/90 text-foreground shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <X className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        )}

        <label className={`flex min-h-12 items-center gap-3 rounded-md border p-3 text-sm ${files.length ? "text-muted-foreground" : ""}`}>
          <Checkbox checked={noDamage} disabled={saving || files.length > 0} onCheckedChange={(v) => { setNoDamage(v === true); setError(null); }} />
          <span>No scratches or damage on {many ? "these bikes" : "this bike"}</span>
        </label>

        {error && <p role="alert" className="rounded-md bg-destructive/10 p-2 text-sm text-destructive">{error}</p>}
      </div>

      <DialogFooter className="gap-2">
        <Button type="button" variant="outline" className="h-12" disabled={saving} onClick={onCancel}>Cancel</Button>
        <Button type="button" className="h-12 min-w-40" disabled={!!blocked || saving} onClick={save}>
          {saving ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Saving…</> : error && !blocked ? "Try again" : "Save and allocate"}
        </Button>
      </DialogFooter>
    </>
  );
}

/** Opens the recorded damage checks (photos or "no damage") for one order. */
export function DamagePhotosButton({ orderId, label, className }: { orderId: string; label: string; className?: string }) {
  const [open, setOpen] = useState(false);
  const q = useQuery({ queryKey: ["damage-checks", orderId], queryFn: () => listDamageChecks(orderId), enabled: open, staleTime: 30 * 60 * 1000 });

  return (
    <>
      <Button type="button" size="sm" variant="outline" className={className} aria-label={`Damage photos for ${label}`} onClick={() => setOpen(true)}>
        <Camera className="mr-1 h-3 w-3" />Damage photos
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Damage photos</DialogTitle>
            <DialogDescription>{label}</DialogDescription>
          </DialogHeader>
          <div className="min-h-32 space-y-4" aria-busy={q.isPending}>
            {q.isPending ? (
              <div className="grid grid-cols-3 gap-2" role="status" aria-label="Loading damage photos">
                {[0, 1, 2].map((i) => <div key={i} className="aspect-square animate-pulse rounded-md bg-muted motion-reduce:animate-none" />)}
              </div>
            ) : q.isError ? (
              <div className="flex min-h-32 flex-col items-center justify-center gap-2 rounded-md bg-muted p-4 text-center text-sm">
                <ImageOff className="h-5 w-5 text-muted-foreground" />
                Couldn't load the damage photos
                <Button size="sm" variant="outline" onClick={() => q.refetch()}>Retry</Button>
              </div>
            ) : q.data.length === 0 ? (
              <p className="text-sm text-muted-foreground">No damage check has been recorded for this bike yet. It is asked for the next time the bike is put in a bay.</p>
            ) : q.data.map((check) => (
              <section key={check.id} className="space-y-2">
                <p className="text-xs text-muted-foreground">
                  {check.checked_by_name || "Unknown"} · {formatWorkshopDateTime(check.created_at)}
                </p>
                {check.no_damage ? (
                  <p className="flex items-center gap-2 text-sm"><CheckCircle className="h-4 w-4 text-status-done" />No scratches or damage found</p>
                ) : (
                  <ul className="grid grid-cols-3 gap-2">
                    {check.urls.map((url, i) => (
                      <li key={url} className="aspect-square overflow-hidden rounded-md border bg-muted">
                        <a href={url} target="_blank" rel="noreferrer" aria-label={`Open damage photo ${i + 1} full size`}>
                          <img src={url} alt={`Damage photo ${i + 1}`} loading="lazy" className="h-full w-full object-cover" />
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
