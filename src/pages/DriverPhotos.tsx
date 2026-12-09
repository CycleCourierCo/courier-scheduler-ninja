import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera, Check, CheckCircle2, Images, Loader2, RotateCw, ScanLine, X } from "lucide-react";
import BrandLogo from "@/components/BrandLogo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import QrScanView from "@/components/scan/QrScanView";
import { CameraControls } from "@/components/scan/CameraControls";
import { useRearCamera } from "@/hooks/useRearCamera";
import { parseScannedRef } from "@/lib/labelScan";
import { visibleCameraCrop } from "@/lib/camera";
import {
  isPhotoPin, isSideSection, MAX_PHOTOS_PER_PART, MAX_PHOTOS_PER_SECTION, PART_HINTS, PART_LABELS, partsInOrder, PHOTO_SECTIONS, photoSaveError,
  SECTION_LABELS, slotKey, type PhotoSection, type PhotoStage, type SidePart, type SlotCounts,
} from "@/lib/driverPhotos";
import { BikeOutline } from "@/components/driver-photos/BikeOutline";
import { checkDriverPin, DriverPhotoRefusal, lookupDriverBike, removeDriverPhoto, saveDriverPhotos, type DriverBikeView } from "@/services/driverPhotoService";

const PIN_KEY = "ccc_driver_photo_pin";
const NAME_KEY = "ccc_driver_photo_name";
const STAGE_TITLE: Record<PhotoStage, string> = { collection: "Collection photos", delivery: "Delivery photos" };
const isStage = (s: string | null): s is PhotoStage => s === "collection" || s === "delivery";

/** Drivers' photo page: no sign-in, no site header or footer. PIN → scan label → both sides in three labelled parts, plus two optional sections. */
export default function DriverPhotos() {
  const [pin, setPin] = useState(() => localStorage.getItem(PIN_KEY) ?? "");
  const [driver, setDriver] = useState(() => localStorage.getItem(NAME_KEY) ?? "");
  const [params, setParams] = useSearchParams();
  const ref = parseScannedRef(params.get("ref") ?? "");
  const stageParam = isStage(params.get("stage")) ? (params.get("stage") as PhotoStage) : null;
  // Shown on the scan screen after a save, so the driver is ready for the next bike straight away.
  const [savedNote, setSavedNote] = useState<string | null>(null);

  useEffect(() => { document.title = "Driver photos — Cycle Courier Co."; }, []);

  const signOut = () => {
    localStorage.removeItem(PIN_KEY); localStorage.removeItem(NAME_KEY);
    setPin(""); setDriver("");
    // Drop the bike too: entering a PIN must always land on a fresh scan screen.
    setSavedNote(null); setParams({});
  };
  const signIn = (p: string, name: string) => {
    localStorage.setItem(PIN_KEY, p); localStorage.setItem(NAME_KEY, name);
    setPin(p); setDriver(name);
  };

  return (
    <main className="mx-auto min-h-dvh w-full max-w-md bg-background px-4 py-5 text-foreground">
      <BrandLogo compact withWordmark className="mb-5" />
      {!pin ? (
        <PinForm onDone={signIn} />
      ) : (
        <>
          <div className="mb-4 flex items-center justify-between gap-3 text-sm">
            <span className="text-muted-foreground">Driver: <span className="font-medium text-foreground">{driver || "—"}</span></span>
            <button type="button" className="min-h-12 px-2 underline underline-offset-4" onClick={signOut}>Not you?</button>
          </div>
          {ref ? (
            <BikePhotos key={`${ref}:${stageParam ?? ""}`} pin={pin} bikeRef={ref} stage={stageParam}
              onStage={(s) => setParams({ ref, stage: s })}
              onNext={() => setParams({})}
              onSaved={(note) => { setSavedNote(note); setParams({}); }}
              onBadPin={signOut} />
          ) : (
            <Scan note={savedNote} onRef={(r) => { setSavedNote(null); setParams({ ref: r }); }} />
          )}
        </>
      )}
    </main>
  );
}

function PinForm({ onDone }: { onDone: (pin: string, name: string) => void }) {
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isPhotoPin(value)) { setError("Your PIN is six digits."); return; }
    setBusy(true); setError(null);
    try {
      const { driver } = await checkDriverPin(value);
      onDone(value, driver);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't check your PIN. Try again.");
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} className="space-y-4 pt-8">
      <h1 className="text-2xl font-semibold">Driver photos</h1>
      <p className="text-sm text-muted-foreground">Enter your photo PIN. This phone will remember it.</p>
      <div className="space-y-2">
        <Label htmlFor="driver-pin">Photo PIN</Label>
        <Input id="driver-pin" inputMode="numeric" autoComplete="off" maxLength={6} value={value}
          onChange={(e) => setValue(e.target.value.replace(/\D/g, "").slice(0, 6))}
          className="h-14 text-center font-mono text-2xl tracking-[0.4em]" aria-invalid={!!error} aria-describedby={error ? "driver-pin-error" : undefined} />
        {error && <p id="driver-pin-error" role="alert" className="text-sm text-destructive">{error}</p>}
      </div>
      <Button type="submit" className="h-12 w-full" disabled={busy}>
        {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{busy ? "Checking…" : "Continue"}
      </Button>
    </form>
  );
}

function Scan({ note, onRef }: { note: string | null; onRef: (ref: string) => void }) {
  const [camera, setCamera] = useState(true);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const onCode = (text: string) => { const r = parseScannedRef(text); if (r && !/^CCCBAY/i.test(r)) onRef(r); };
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const r = parseScannedRef(typed);
    if (!r) { setError("Type the tracking number from the label."); return; }
    onRef(r);
  };
  return (
    <div className="space-y-4">
      {note && (
        <div role="status" className="flex items-center gap-3 rounded-md bg-muted/50 p-4">
          <CheckCircle2 className="h-6 w-6 shrink-0 text-status-done" aria-hidden />
          <p className="text-sm">{note}</p>
        </div>
      )}
      <h1 className="text-2xl font-semibold">{note ? "Scan the next bike's label" : "Scan the bike's label"}</h1>
      {camera ? (
        <QrScanView onCode={onCode} onFail={() => setCamera(false)}>
          <ScanLine className="pointer-events-none absolute inset-0 m-auto h-24 w-24 text-primary-foreground/80" aria-hidden />
        </QrScanView>
      ) : (
        <Button type="button" variant="secondary" className="h-12 w-full" onClick={() => setCamera(true)}>
          <Camera className="mr-2 h-4 w-4" />Open camera
        </Button>
      )}
      <form onSubmit={submit} className="space-y-2">
        <Label htmlFor="driver-ref">Or type the tracking number</Label>
        <div className="flex gap-2">
          <Input id="driver-ref" value={typed} onChange={(e) => { setTyped(e.target.value); setError(null); }} autoCapitalize="characters" autoComplete="off" className="h-12 font-mono" />
          <Button type="submit" className="h-12">Find</Button>
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </form>
    </div>
  );
}

function BikePhotos({ pin, bikeRef, stage, onStage, onNext, onSaved, onBadPin }: {
  pin: string; bikeRef: string; stage: PhotoStage | null;
  onStage: (s: PhotoStage) => void; onNext: () => void; onSaved: (note: string) => void; onBadPin: () => void;
}) {
  const queryClient = useQueryClient();
  const key = ["driver-photos", bikeRef, stage];
  const query = useQuery<DriverBikeView, Error>({
    queryKey: key,
    queryFn: () => lookupDriverBike(pin, bikeRef, stage),
    retry: (n, e) => !(e instanceof DriverPhotoRefusal) && n < 2,
    staleTime: 0,
  });
  const uploaded = useRef(new Map<File, string>());
  // New photos per slot (slotKey): "damage", "drive_side:rear", …
  const [files, setFiles] = useState<Partial<Record<string, File[]>>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A saved photo waiting for the driver's "Remove" confirmation, and the one being removed.
  const [confirming, setConfirming] = useState<{ path: string; label: string } | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  // Asking before leaving a bike with photos that haven't been saved yet.
  const [leaving, setLeaving] = useState(false);

  const refusal = query.error instanceof DriverPhotoRefusal ? query.error : null;
  useEffect(() => { if (refusal?.code === "bad_pin") onBadPin(); }, [refusal, onBadPin]);

  if (query.isPending) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Finding the bike">
        <Skeleton className="h-8 w-2/3" /><Skeleton className="h-5 w-1/2" />
        {PHOTO_SECTIONS.map((s) => <Skeleton key={s} className="h-28 w-full" />)}
      </div>
    );
  }
  if (query.isError) {
    return (
      <div role="alert" className="space-y-4 rounded-md bg-muted/50 p-5 text-center">
        <p className="text-sm">{query.error.message}</p>
        <div className="flex flex-col gap-2">
          {!refusal && (
            <Button type="button" variant="outline" className="h-12" onClick={() => query.refetch()} disabled={query.isFetching}>
              <RotateCw className="mr-2 h-4 w-4" />{query.isFetching ? "Retrying…" : "Retry"}
            </Button>
          )}
          <Button type="button" className="h-12" onClick={onNext}>Scan another bike</Button>
        </div>
      </div>
    );
  }

  const view = query.data;
  const header = (
    <div className="mb-4">
      <p className="font-mono text-xs text-muted-foreground">{view.tracking_number}</p>
      <p className="text-lg font-medium">{view.bike}{view.bikes > 1 ? ` (${view.bikes} bikes)` : ""}</p>
    </div>
  );

  if (!view.stage) {
    return (
      <div className="space-y-4">
        {header}
        <p className="rounded-md bg-muted/50 p-4 text-sm">
          {view.state === "cancelled" ? "This booking was cancelled, so no photos are needed." : "This bike has already been delivered. No more photos can be added."}
        </p>
        <Button type="button" className="h-12 w-full" onClick={onNext}>Scan another bike</Button>
      </div>
    );
  }

  const current = view.stage;
  const other = view.stages.find((s) => s !== current);
  if (view.taken) {
    return (
      <div className="space-y-4">
        {header}
        <h1 className="text-2xl font-semibold">{STAGE_TITLE[current]}</h1>
        <p className="rounded-md bg-muted/50 p-4 text-sm">
          Another driver has already saved the {STAGE_TITLE[current].toLowerCase()} for this bike, so you can't add more.
        </p>
        {other && (
          <Button type="button" variant="outline" className="h-12 w-full" onClick={() => onStage(other)}>
            Switch to {STAGE_TITLE[other].toLowerCase()}
          </Button>
        )}
        <Button type="button" className="h-12 w-full" onClick={onNext}>Scan another bike</Button>
      </div>
    );
  }
  const adding: SlotCounts = Object.fromEntries(Object.entries(files).map(([slot, list]) => [slot, list?.length ?? 0]));
  const total = Object.values(adding).reduce<number>((a, b) => a + (b ?? 0), 0);
  const setSlot = (slot: string, update: (prev: File[]) => File[]) => { setFiles((f) => ({ ...f, [slot]: update(f[slot] ?? []) })); setError(null); };
  const blocked = photoSaveError(view.counts, adding);

  const save = async () => {
    if (blocked || saving) return;
    setSaving(true); setError(null);
    try {
      await saveDriverPhotos({ pin, orderId: view.order_id, stage: current, files, uploaded: uploaded.current });
      queryClient.removeQueries({ queryKey: ["driver-photos", bikeRef] });
      onSaved(`${total} ${total === 1 ? "photo" : "photos"} saved to ${STAGE_TITLE[current].toLowerCase()} for ${view.tracking_number}.`);
    } catch (e) {
      if (e instanceof DriverPhotoRefusal && e.code === "bad_pin") { onBadPin(); return; }
      setError(e instanceof Error ? e.message : "Couldn't save the photos. Try again.");
    } finally {
      setSaving(false);
    }
  };

  const removeSaved = async (path: string) => {
    if (removing || saving) return;
    setRemoving(path); setError(null);
    try {
      await removeDriverPhoto(pin, view.order_id, current, path);
      queryClient.setQueryData<DriverBikeView>(key, (old) => {
        const gone = old?.saved.find((p) => p.path === path);
        if (!old || !gone) return old;
        return {
          ...old,
          saved: old.saved.filter((p) => p.path !== path),
          counts: { ...old.counts, [slotKey(gone.section, gone.part)]: Math.max((old.counts[slotKey(gone.section, gone.part)] ?? 1) - 1, 0) },
        };
      });
    } catch (e) {
      if (e instanceof DriverPhotoRefusal && e.code === "bad_pin") { onBadPin(); return; }
      setError(e instanceof DriverPhotoRefusal ? e.message : "Couldn't remove that photo. Check your signal and try again.");
    } finally {
      setRemoving(null);
    }
  };

  return (
    <div className="space-y-5 pb-44">
      <div>
        {header}
        <h1 className="text-2xl font-semibold">{STAGE_TITLE[current]}</h1>
        {other && (
          <button type="button" className="min-h-12 text-sm underline underline-offset-4" disabled={saving} onClick={() => onStage(other)}>
            Wrong stage? Switch to {STAGE_TITLE[other].toLowerCase()}
          </button>
        )}
      </div>

      {PHOTO_SECTIONS.map((section) => isSideSection(section) ? (
        <SideSection key={section} section={section} disabled={saving}
          saved={view.saved.filter((p) => p.section === section)} others={view.others ?? {}} removing={removing}
          onRemoveSaved={(path, label) => setConfirming({ path, label })}
          files={files} onFiles={setSlot} />
      ) : (
        <Section key={section} section={section} disabled={saving}
          saved={view.saved.filter((p) => p.section === section)} others={view.others?.[section] ?? 0} removing={removing}
          onRemoveSaved={(path, label) => setConfirming({ path, label })}
          files={files[section] ?? []}
          onFiles={(update) => setSlot(section, update)} />
      ))}

      <div className="fixed inset-x-0 bottom-0 border-t bg-background px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
        <div className="mx-auto max-w-md space-y-2">
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          {!error && blocked && <p className="text-sm text-muted-foreground">{blocked}</p>}
          <div className="grid grid-cols-[auto_1fr] gap-2">
            <Button type="button" variant="outline" className="h-12 px-3" disabled={saving}
              onClick={() => (total > 0 ? setLeaving(true) : onNext())}>
              Another bike
            </Button>
            <Button type="button" className="h-12 w-full" onClick={save} disabled={!!blocked || saving}>
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {saving ? "Saving photos…" : error ? "Retry saving" : total > 0 ? `Save ${total} ${total === 1 ? "photo" : "photos"}` : "Save photos"}
            </Button>
          </div>
        </div>
      </div>

      <AlertDialog open={leaving} onOpenChange={setLeaving}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Leave without saving?</AlertDialogTitle>
            <AlertDialogDescription>
              {total} {total === 1 ? "photo hasn't" : "photos haven't"} been saved for {view.tracking_number} and will be lost.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-12">Stay on this bike</AlertDialogCancel>
            <AlertDialogAction className="h-12" onClick={onNext}>Leave, do another bike</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!confirming} onOpenChange={(o) => { if (!o) setConfirming(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove this photo?</AlertDialogTitle>
            <AlertDialogDescription>
              {confirming?.label} for {view.tracking_number} will be deleted. This can't be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-12">Keep photo</AlertDialogCancel>
            <AlertDialogAction className="h-12 bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => { const c = confirming; setConfirming(null); if (c) removeSaved(c.path); }}>
              Remove photo
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function Section({ section, saved, others, removing, onRemoveSaved, files, onFiles, disabled }: {
  section: PhotoSection; saved: DriverBikeView["saved"]; /** Photos another driver saved here: counted, never shown. */ others: number; removing: string | null; onRemoveSaved: (path: string, label: string) => void; files: File[]; onFiles: (update: (prev: File[]) => File[]) => void; disabled: boolean;
}) {
  const library = useRef<HTMLInputElement>(null);
  const phoneCamera = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [live, setLive] = useState(false);
  // Set when the in-page camera can't open (blocked or unsupported): fall back to the phone's own camera.
  const [noLive, setNoLive] = useState(false);
  const previews = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files]);
  useEffect(() => () => previews.forEach((u) => URL.revokeObjectURL(u)), [previews]);
  const taken = saved.length + others;
  const room = MAX_PHOTOS_PER_SECTION - taken - files.length;
  const label = SECTION_LABELS[section];

  const add = (picked: File[]) => {
    const images = picked.filter((f) => f.type.startsWith("image/"));
    setProblem(images.length > room ? `${label} can have at most ${MAX_PHOTOS_PER_SECTION} photos, so only the first ${Math.max(room, 0)} were added` : null);
    if (images.length) onFiles((prev) => [...prev, ...images.slice(0, Math.max(MAX_PHOTOS_PER_SECTION - taken - prev.length, 0))]);
  };
  const pick = (input: HTMLInputElement) => { add(Array.from(input.files ?? [])); input.value = ""; };

  return (
    <section aria-label={label} className="space-y-3 rounded-md border bg-card p-4">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-medium">{label}</h2>
        <span className="shrink-0 text-xs text-muted-foreground">{`${taken + files.length} of ${MAX_PHOTOS_PER_SECTION}`}</span>
      </div>
      {others > 0 && (
        <p className="text-xs text-muted-foreground">{others} {others === 1 ? "photo" : "photos"} already saved by another driver.</p>
      )}
      {(saved.length > 0 || files.length > 0) && (
        <ul className="grid grid-cols-3 gap-2">
          {saved.map((photo, i) => (
            <li key={photo.path} className="relative" aria-busy={removing === photo.path}>
              <img src={photo.url} alt={`${label} photo ${i + 1}, saved`} loading="lazy"
                className={`aspect-square w-full rounded-md object-cover ${removing === photo.path ? "opacity-40" : ""}`} />
              <span className="absolute bottom-1 left-1 rounded bg-background/90 px-1 text-[11px]">{removing === photo.path ? "Removing…" : "Saved"}</span>
              {photo.mine && (
                <button type="button" disabled={disabled || !!removing} aria-label={`Remove ${label} saved photo ${i + 1}`}
                  className="absolute right-0 top-0 flex h-12 w-12 items-start justify-end p-1"
                  onClick={() => onRemoveSaved(photo.path, `${label} photo ${i + 1}`)}>
                  <span className="rounded-full bg-background/90 p-1">
                    {removing === photo.path ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <X className="h-4 w-4" aria-hidden />}
                  </span>
                </button>
              )}
            </li>
          ))}
          {previews.map((url, i) => (
            <li key={url} className="relative">
              <img src={url} alt={`${label} new photo ${i + 1}`} className="aspect-square w-full rounded-md object-cover" />
              <button type="button" disabled={disabled} aria-label={`Remove ${label} new photo ${i + 1}`}
                className="absolute right-0 top-0 flex h-12 w-12 items-start justify-end p-1"
                onClick={() => onFiles((prev) => prev.filter((_, n) => n !== i))}>
                <span className="rounded-full bg-background/90 p-1"><X className="h-4 w-4" aria-hidden /></span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <input ref={phoneCamera} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => pick(e.target)} />
      <input ref={library} type="file" accept="image/*" multiple className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => pick(e.target)} />
      {room <= 0 ? (
        <p className="text-sm text-muted-foreground">Section full. Remove a photo to add another.</p>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <Button type="button" variant="secondary" className="h-12 px-2" disabled={disabled}
            onClick={() => (noLive ? phoneCamera.current?.click() : setLive(true))}>
            <Camera className="mr-2 h-4 w-4 shrink-0" aria-hidden />Take photos
          </Button>
          <Button type="button" variant="outline" className="h-12 px-2" disabled={disabled} onClick={() => library.current?.click()}>
            <Images className="mr-2 h-4 w-4 shrink-0" aria-hidden />From library
          </Button>
        </div>
      )}
      {noLive && room > 0 && <p className="text-sm text-muted-foreground">The camera couldn't open on this page. Tap Take photos again to use your phone's camera instead.</p>}
      {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
      {live && room > 0 && (
        <LiveCamera label={label} room={room} onShot={(f) => add([f])} onClose={() => setLive(false)}
          onUnavailable={() => { setLive(false); setNoLive(true); }} />
      )}
    </section>
  );
}

/** One side of the bike: three labelled parts (rear, middle, front), each of which needs a photo. */
function SideSection({ section, saved, others, removing, onRemoveSaved, files, onFiles, disabled }: {
  section: PhotoSection; saved: DriverBikeView["saved"]; /** Photos other drivers saved, per slot: counted, never shown. */ others: SlotCounts; removing: string | null; onRemoveSaved: (path: string, label: string) => void;
  files: Partial<Record<string, File[]>>; onFiles: (slot: string, update: (prev: File[]) => File[]) => void; disabled: boolean;
}) {
  const label = SECTION_LABELS[section];
  const parts = partsInOrder(section);
  const mirrored = section === "non_drive_side";
  const library = useRef<HTMLInputElement>(null);
  const phoneCamera = useRef<HTMLInputElement>(null);
  // Which part the phone's own camera or the library was opened for.
  const target = useRef<SidePart>(parts[0]);
  const [camPart, setCamPart] = useState<SidePart | null>(null);
  const [noLive, setNoLive] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const [a, b, c] = parts.map((p) => files[slotKey(section, p)]);
  const previews = useMemo(() => {
    const urls = new Map<File, string>();
    for (const list of [a, b, c]) for (const f of list ?? []) urls.set(f, URL.createObjectURL(f));
    return urls;
  }, [a, b, c]);
  useEffect(() => () => previews.forEach((u) => URL.revokeObjectURL(u)), [previews]);

  const savedOf = (p: SidePart) => saved.filter((x) => x.part === p);
  const newOf = (p: SidePart) => files[slotKey(section, p)] ?? [];
  const othersOf = (p: SidePart) => others[slotKey(section, p)] ?? 0;
  const countOf = (p: SidePart) => savedOf(p).length + othersOf(p) + newOf(p).length;
  const counts = Object.fromEntries(parts.map((p) => [p, countOf(p)])) as Record<SidePart, number>;
  const unlabelled = saved.filter((x) => !x.part);
  const done = parts.filter((p) => counts[p] > 0).length;
  const nextPart = parts.find((p) => counts[p] === 0) ?? parts.find((p) => counts[p] < MAX_PHOTOS_PER_PART);

  const add = (part: SidePart, picked: File[]) => {
    const images = picked.filter((f) => f.type.startsWith("image/"));
    const room = MAX_PHOTOS_PER_PART - counts[part];
    setProblem(images.length > room ? `${label} – ${PART_LABELS[part]} can have at most ${MAX_PHOTOS_PER_PART} photos, so only the first ${Math.max(room, 0)} ${room === 1 ? "was" : "were"} added` : null);
    const savedCount = savedOf(part).length + othersOf(part);
    if (images.length) onFiles(slotKey(section, part), (prev) => [...prev, ...images.slice(0, Math.max(MAX_PHOTOS_PER_PART - savedCount - prev.length, 0))]);
  };
  const pick = (input: HTMLInputElement) => { add(target.current, Array.from(input.files ?? [])); input.value = ""; };
  const openCamera = (part: SidePart) => {
    if (noLive) { target.current = part; phoneCamera.current?.click(); } else setCamPart(part);
  };
  const shot = (file: File) => {
    if (!camPart) return;
    add(camPart, [file]);
    // Move on to the next part that still has no photo.
    const next = parts.find((p) => p !== camPart && counts[p] === 0);
    if (next) setCamPart(next);
  };

  return (
    <section aria-label={label} className="space-y-3 rounded-md border bg-card p-4">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-medium">{label}</h2>
        <span className="shrink-0 text-xs text-muted-foreground">{done} of 3 parts</span>
      </div>
      <ul className="grid grid-cols-3 gap-2">
        {parts.map((part) => {
          const name = `${label} ${PART_LABELS[part].toLowerCase()}`;
          return (
            <li key={part} aria-label={name} className="min-w-0 space-y-2">
              <p className="text-sm font-medium">{PART_LABELS[part]}</p>
              {savedOf(part).map((photo, i) => (
                <div key={photo.path} className="relative" aria-busy={removing === photo.path}>
                  <img src={photo.url} alt={`${name} photo ${i + 1}, saved`} loading="lazy"
                    className={`aspect-[3/4] w-full rounded-md object-cover ${removing === photo.path ? "opacity-40" : ""}`} />
                  <span className="absolute bottom-1 left-1 rounded bg-background/90 px-1 text-[11px]">{removing === photo.path ? "Removing…" : `${PART_LABELS[part]} · saved`}</span>
                  {photo.mine && (
                    <button type="button" disabled={disabled || !!removing} aria-label={`Remove ${name} saved photo ${i + 1}`}
                      className="absolute right-0 top-0 flex h-12 w-12 items-start justify-end p-1"
                      onClick={() => onRemoveSaved(photo.path, `${label} – ${PART_LABELS[part]} photo`)}>
                      <span className="rounded-full bg-background/90 p-1">
                        {removing === photo.path ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <X className="h-4 w-4" aria-hidden />}
                      </span>
                    </button>
                  )}
                </div>
              ))}
              {Array.from({ length: othersOf(part) }, (_, i) => (
                <div key={`other-${i}`} className="flex aspect-[3/4] w-full flex-col items-center justify-center gap-1 rounded-md border bg-muted px-1 text-center text-muted-foreground">
                  <Check className="h-5 w-5" aria-hidden />
                  <span className="text-[11px] leading-tight">Saved by another driver</span>
                </div>
              ))}
              {newOf(part).map((file, i) => (
                <div key={previews.get(file) ?? i} className="relative">
                  <img src={previews.get(file)} alt={`${name} new photo ${i + 1}`} className="aspect-[3/4] w-full rounded-md object-cover" />
                  <span className="absolute bottom-1 left-1 rounded bg-background/90 px-1 text-[11px]">{PART_LABELS[part]}</span>
                  <button type="button" disabled={disabled} aria-label={`Remove ${name} new photo ${i + 1}`}
                    className="absolute right-0 top-0 flex h-12 w-12 items-start justify-end p-1"
                    onClick={() => onFiles(slotKey(section, part), (prev) => prev.filter((f) => f !== file))}>
                    <span className="rounded-full bg-background/90 p-1"><X className="h-4 w-4" aria-hidden /></span>
                  </button>
                </div>
              ))}
              {counts[part] < MAX_PHOTOS_PER_PART && (
                <>
                  <button type="button" disabled={disabled} aria-label={`Take ${name} photo`} onClick={() => openCamera(part)}
                    className={`flex w-full flex-col items-center justify-center gap-1 rounded-md border border-dashed px-1 text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 ${counts[part] === 0 ? "aspect-[3/4]" : "min-h-12 py-2"}`}>
                    {counts[part] === 0 && <BikeOutline part={part} mirrored={mirrored} className="h-3/5 w-full" />}
                    <span className="text-xs">{counts[part] === 0 ? "Needed" : "Add another"}</span>
                  </button>
                  <Button type="button" variant="outline" className="h-12 w-full px-1 text-xs" disabled={disabled} aria-label={`Choose ${name} photo from library`}
                    onClick={() => { target.current = part; library.current?.click(); }}>
                    <Images className="mr-1 h-3.5 w-3.5 shrink-0" aria-hidden />Library
                  </Button>
                </>
              )}
            </li>
          );
        })}
      </ul>
      {unlabelled.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">Earlier photos without a part. Rear, middle and front are still needed.</p>
          <ul className="grid grid-cols-3 gap-2">
            {unlabelled.map((photo, i) => (
              <li key={photo.path} className="relative" aria-busy={removing === photo.path}>
                <img src={photo.url} alt={`${label} earlier photo ${i + 1}, saved`} loading="lazy"
                  className={`aspect-square w-full rounded-md object-cover ${removing === photo.path ? "opacity-40" : ""}`} />
                {photo.mine && (
                  <button type="button" disabled={disabled || !!removing} aria-label={`Remove ${label} earlier photo ${i + 1}`}
                    className="absolute right-0 top-0 flex h-12 w-12 items-start justify-end p-1"
                    onClick={() => onRemoveSaved(photo.path, `${label} photo ${i + 1}`)}>
                    <span className="rounded-full bg-background/90 p-1"><X className="h-4 w-4" aria-hidden /></span>
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      <input ref={phoneCamera} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => pick(e.target)} />
      <input ref={library} type="file" accept="image/*" multiple className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => pick(e.target)} />
      {nextPart && (
        <Button type="button" variant="secondary" className="h-12 w-full px-2" disabled={disabled} onClick={() => openCamera(nextPart)}>
          <Camera className="mr-2 h-4 w-4 shrink-0" aria-hidden />{done === 0 ? "Take photos" : done < 3 ? `Take ${PART_LABELS[nextPart].toLowerCase()} photo` : "Take another photo"}
        </Button>
      )}
      {noLive && <p className="text-sm text-muted-foreground">The camera couldn't open on this page. Tap a part to use your phone's camera instead.</p>}
      {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
      {camPart && (
        <LiveCamera label={label} room={MAX_PHOTOS_PER_PART - counts[camPart]} onShot={shot} onClose={() => setCamPart(null)}
          onUnavailable={() => { setCamPart(null); setNoLive(true); }}
          guide={{ part: camPart, parts, mirrored, counts, onPart: setCamPart }} />
      )}
    </section>
  );
}

/** Full-screen camera that stays open, so the driver can take several photos in a row. */
function LiveCamera({ label, room, onShot, onClose, onUnavailable, guide }: {
  label: string; room: number; onShot: (file: File) => void; onClose: () => void; onUnavailable: () => void;
  /** Side photos: which part to frame, shown as an outline over the picture (never saved into it). */
  guide?: { part: SidePart; parts: SidePart[]; mirrored: boolean; counts: Record<SidePart, number>; onPart: (p: SidePart) => void };
}) {
  const dialog = useRef<HTMLDivElement>(null);
  const view = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const shutter = useRef<HTMLButtonElement>(null);
  const instructions = useId();
  const [busy, setBusy] = useState(false);
  const [taken, setTaken] = useState(0);
  const cam = useRearCamera(true, video, { hd: true, onFail: onUnavailable });
  const ready = cam.ready;
  useEffect(() => { if (ready) shutter.current?.focus(); }, [ready]);

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const app = document.getElementById("root");
    const wasInert = app?.hasAttribute("inert") ?? false;
    app?.setAttribute("inert", "");
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      if (!wasInert) app?.removeAttribute("inert");
      previousFocus?.focus();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const trapFocus = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "Tab") return;
    const items = Array.from(dialog.current?.querySelectorAll<HTMLElement>("button:not([disabled]), [href], input:not([disabled]), [tabindex]:not([tabindex='-1'])") ?? [])
      .filter((el) => el.getClientRects().length > 0);
    if (!items.length) return;
    const first = items[0], last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };

  const shoot = () => {
    const v = video.current, frame = view.current;
    if (!v || !frame || !v.videoWidth || busy || room <= 0) return;
    setBusy(true);
    const crop = visibleCameraCrop(v.videoWidth, v.videoHeight, frame.clientWidth, frame.clientHeight);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(crop.width)); canvas.height = Math.max(1, Math.round(crop.height));
    canvas.getContext("2d")?.drawImage(v, crop.x, crop.y, crop.width, crop.height, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => {
      if (blob) { onShot(new File([blob], `photo-${Date.now()}.jpg`, { type: "image/jpeg" })); setTaken((n) => n + 1); }
      setBusy(false);
    }, "image/jpeg", 0.9);
  };

  const heading = guide ? `${label} · ${PART_LABELS[guide.part]}` : label;
  const hint = guide
    ? room > 0 ? `Fit the outline: ${PART_HINTS[guide.part].toLowerCase()}` : `${PART_LABELS[guide.part]} has ${MAX_PHOTOS_PER_PART} photos. Pick another part or tap Done.`
    : `${taken} taken · ${room > 0 ? `${room} left` : "section full"}`;

  return createPortal(
    <div ref={dialog} role="dialog" aria-modal="true" aria-label={guide ? `${label} ${PART_LABELS[guide.part].toLowerCase()} camera` : `${label} camera`}
      aria-describedby={instructions} onKeyDown={trapFocus}
      className="fixed inset-0 z-50 grid grid-rows-[auto_minmax(0,1fr)_auto_auto] bg-foreground pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] pt-[env(safe-area-inset-top)] text-background landscape:grid-cols-[minmax(0,1fr)_11rem] landscape:grid-rows-[auto_minmax(0,1fr)_auto]">
      <div className="px-4 py-3 landscape:col-start-2 landscape:row-start-1 landscape:px-3 landscape:py-2">
        <div className="flex items-center justify-between gap-3 landscape:block">
          <p className="min-w-0 break-words font-medium landscape:text-sm">{heading}</p>
          {guide && (
            <p role="status" className="shrink-0 text-sm landscape:text-xs">
              {guide.parts.every((p) => guide.counts[p] > 0) ? "All 3 taken" : `${guide.parts.indexOf(guide.part) + 1} of 3`}
            </p>
          )}
        </div>
        <p id={instructions} className="text-sm text-background/80 landscape:mt-1 landscape:text-xs">{hint}</p>
      </div>
      <div ref={view} className="relative min-h-0 overflow-hidden landscape:col-start-1 landscape:row-start-1 landscape:row-end-4">
        <video ref={video} playsInline muted className="h-full w-full object-cover" aria-label="Camera view" />
        <CameraControls camera={cam}>
          {guide && (
            <>
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-5">
                <BikeOutline part={guide.part} mirrored={guide.mirrored} dashed className="h-full w-full text-background/80" />
              </div>
              <BikeOutline highlight={guide.part} mirrored={guide.mirrored} className="pointer-events-none absolute left-2 top-2 h-14 w-24 rounded-md bg-foreground/70 p-1 text-background" />
            </>
          )}
        </CameraControls>
        {!ready && <p className="absolute inset-0 flex items-center justify-center text-sm" aria-live="polite">Opening camera…</p>}
        {busy && <div className="pointer-events-none absolute inset-0 bg-background/60" aria-hidden />}
      </div>
      {guide && (
        <div role="group" aria-label="Part of the bike" className="grid min-h-0 grid-cols-3 gap-2 px-4 pt-3 landscape:col-start-2 landscape:row-start-2 landscape:grid-cols-1 landscape:content-center landscape:gap-1.5 landscape:overflow-y-auto landscape:px-3 landscape:py-1">
          {guide.parts.map((p) => (
            <button key={p} type="button" aria-pressed={p === guide.part} onClick={() => guide.onPart(p)}
              className={`flex h-12 shrink-0 items-center justify-center gap-1 rounded-md border border-background/60 text-sm font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-background ${p === guide.part ? "bg-background text-foreground" : ""}`}>
              {guide.counts[p] > 0 && <Check className="h-4 w-4 shrink-0" aria-hidden />}
              {PART_LABELS[p]}
              {guide.counts[p] > 0 && <span className="sr-only">, taken</span>}
            </button>
          ))}
        </div>
      )}
      <div className="grid grid-cols-3 items-center gap-3 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4 landscape:col-start-2 landscape:row-start-3 landscape:grid-cols-[auto_1fr] landscape:gap-2 landscape:px-3 landscape:pb-[max(0.5rem,env(safe-area-inset-bottom))] landscape:pt-1">
        <span className="landscape:hidden" />
        <button ref={shutter} type="button" onClick={shoot} disabled={!ready || busy || room <= 0} aria-label="Take photo"
          className="mx-auto h-[72px] w-[72px] rounded-full landscape:h-16 landscape:w-16 border-4 border-background bg-background/20 transition-transform active:scale-95 disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-background">
          <span className="mx-auto block h-12 w-12 rounded-full bg-background" aria-hidden />
        </button>
        <Button type="button" variant="secondary" className="h-12 justify-self-end px-5 landscape:w-full landscape:px-2" onClick={onClose}>Done</Button>
      </div>
    </div>,
    document.body,
  );
}
