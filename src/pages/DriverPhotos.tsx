import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera, CheckCircle2, Images, Loader2, RotateCw, ScanLine, X } from "lucide-react";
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
import {
  isPhotoPin, MAX_PHOTOS_PER_SECTION, PHOTO_SECTIONS, photoSaveError, REQUIRED_SECTIONS, SECTION_LABELS,
  type PhotoSection, type PhotoStage,
} from "@/lib/driverPhotos";
import { checkDriverPin, DriverPhotoRefusal, lookupDriverBike, removeDriverPhoto, saveDriverPhotos, type DriverBikeView } from "@/services/driverPhotoService";

const PIN_KEY = "ccc_driver_photo_pin";
const NAME_KEY = "ccc_driver_photo_name";
const STAGE_TITLE: Record<PhotoStage, string> = { collection: "Collection photos", delivery: "Delivery photos" };
const isStage = (s: string | null): s is PhotoStage => s === "collection" || s === "delivery";

/** Drivers' photo page: no sign-in, no site header or footer. PIN → scan label → four photo sections. */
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
  const [files, setFiles] = useState<Partial<Record<PhotoSection, File[]>>>({});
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
  const adding = Object.fromEntries(PHOTO_SECTIONS.map((s) => [s, files[s]?.length ?? 0])) as Record<PhotoSection, number>;
  const total = Object.values(adding).reduce((a, b) => a + b, 0);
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
          counts: { ...old.counts, [gone.section]: Math.max((old.counts[gone.section] ?? 1) - 1, 0) },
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
    <div className="space-y-5 pb-28">
      <div>
        {header}
        <h1 className="text-2xl font-semibold">{STAGE_TITLE[current]}</h1>
        {other && (
          <button type="button" className="min-h-12 text-sm underline underline-offset-4" disabled={saving} onClick={() => onStage(other)}>
            Wrong stage? Switch to {STAGE_TITLE[other].toLowerCase()}
          </button>
        )}
      </div>

      {PHOTO_SECTIONS.map((section) => (
        <Section key={section} section={section} disabled={saving}
          saved={view.saved.filter((p) => p.section === section)} removing={removing}
          onRemoveSaved={(path, label) => setConfirming({ path, label })}
          files={files[section] ?? []}
          onFiles={(update) => { setFiles((f) => ({ ...f, [section]: update(f[section] ?? []) })); setError(null); }} />
      ))}

      <div className="fixed inset-x-0 bottom-0 border-t bg-background px-4 py-3">
        <div className="mx-auto max-w-md space-y-2">
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          {!error && blocked && total > 0 && <p className="text-sm text-muted-foreground">{blocked}</p>}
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

function Section({ section, saved, removing, onRemoveSaved, files, onFiles, disabled }: {
  section: PhotoSection; saved: DriverBikeView["saved"]; removing: string | null; onRemoveSaved: (path: string, label: string) => void; files: File[]; onFiles: (update: (prev: File[]) => File[]) => void; disabled: boolean;
}) {
  const library = useRef<HTMLInputElement>(null);
  const phoneCamera = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [live, setLive] = useState(false);
  // Set when the in-page camera can't open (blocked or unsupported): fall back to the phone's own camera.
  const [noLive, setNoLive] = useState(false);
  const previews = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files]);
  useEffect(() => () => previews.forEach((u) => URL.revokeObjectURL(u)), [previews]);
  const room = MAX_PHOTOS_PER_SECTION - saved.length - files.length;
  const label = SECTION_LABELS[section];
  const required = REQUIRED_SECTIONS.includes(section);

  const add = (picked: File[]) => {
    const images = picked.filter((f) => f.type.startsWith("image/"));
    setProblem(images.length > room ? `${label} can have at most ${MAX_PHOTOS_PER_SECTION} photos, so only the first ${Math.max(room, 0)} were added` : null);
    if (images.length) onFiles((prev) => [...prev, ...images.slice(0, Math.max(MAX_PHOTOS_PER_SECTION - saved.length - prev.length, 0))]);
  };
  const pick = (input: HTMLInputElement) => { add(Array.from(input.files ?? [])); input.value = ""; };

  return (
    <section aria-label={label} className="space-y-3 rounded-md border bg-card p-4">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-medium">{label}</h2>
        <span className="shrink-0 text-xs text-muted-foreground">{required && saved.length + files.length === 0 ? "Needed" : `${saved.length + files.length} of ${MAX_PHOTOS_PER_SECTION}`}</span>
      </div>
      {(saved.length > 0 || files.length > 0) && (
        <ul className="grid grid-cols-3 gap-2">
          {saved.map((photo, i) => (
            <li key={photo.path} className="relative" aria-busy={removing === photo.path}>
              <img src={photo.url} alt={`${label} photo ${i + 1}, saved`} loading="lazy"
                className={`aspect-square w-full rounded-md object-cover ${removing === photo.path ? "opacity-40" : ""}`} />
              <span className="absolute bottom-1 left-1 rounded bg-background/90 px-1 text-[11px]">{removing === photo.path ? "Removing…" : "Saved"}</span>
              {photo.mine && (
                <button type="button" disabled={disabled || !!removing} aria-label={`Remove ${label} saved photo ${i + 1}`}
                  className="absolute right-0 top-0 flex h-11 w-11 items-start justify-end p-1"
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
                className="absolute right-0 top-0 flex h-11 w-11 items-start justify-end p-1"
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

/** Full-screen camera that stays open, so the driver can take several photos in a row. */
function LiveCamera({ label, room, onShot, onClose, onUnavailable }: {
  label: string; room: number; onShot: (file: File) => void; onClose: () => void; onUnavailable: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const shutter = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false);
  const [taken, setTaken] = useState(0);
  const cam = useRearCamera(true, video, { hd: true, onFail: onUnavailable });
  const ready = cam.ready;
  useEffect(() => { if (ready) shutter.current?.focus(); }, [ready]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const shoot = () => {
    const v = video.current;
    if (!v || !v.videoWidth || busy || room <= 0) return;
    setBusy(true);
    const canvas = document.createElement("canvas");
    canvas.width = v.videoWidth; canvas.height = v.videoHeight;
    canvas.getContext("2d")?.drawImage(v, 0, 0);
    canvas.toBlob((blob) => {
      if (blob) { onShot(new File([blob], `photo-${Date.now()}.jpg`, { type: "image/jpeg" })); setTaken((n) => n + 1); }
      setBusy(false);
    }, "image/jpeg", 0.9);
  };

  return (
    <div role="dialog" aria-modal="true" aria-label={`${label} camera`} className="fixed inset-0 z-50 flex flex-col bg-foreground text-background">
      <div className="flex items-center justify-between gap-3 px-4 py-3">
        <p className="min-w-0 truncate font-medium">{label}</p>
        <p role="status" className="shrink-0 text-sm">{taken} taken · {room > 0 ? `${room} left` : "section full"}</p>
      </div>
      <div className="relative min-h-0 flex-1">
        <video ref={video} playsInline muted className="h-full w-full object-contain" aria-label="Camera view" />
        <CameraControls camera={cam} />
        {!ready && <p className="absolute inset-0 flex items-center justify-center text-sm" aria-live="polite">Opening camera…</p>}
        {busy && <div className="pointer-events-none absolute inset-0 bg-background/60" aria-hidden />}
      </div>
      <div className="grid grid-cols-3 items-center gap-3 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4">
        <span />
        <button ref={shutter} type="button" onClick={shoot} disabled={!ready || busy || room <= 0} aria-label="Take photo"
          className="mx-auto h-[72px] w-[72px] rounded-full border-4 border-background bg-background/20 transition-transform active:scale-95 disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-background">
          <span className="mx-auto block h-12 w-12 rounded-full bg-background" aria-hidden />
        </button>
        <Button type="button" variant="secondary" className="h-12 justify-self-end px-5" onClick={onClose}>Done</Button>
      </div>
    </div>
  );
}
