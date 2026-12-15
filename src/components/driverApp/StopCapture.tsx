// 10 Collection and 11 Delivery: photos, damage marks, e-bike items, signature and the label scan for one job.
import { useEffect, useMemo, useRef, useState } from "react";
import { format } from "date-fns";
import { Bike, Camera, Check, ChevronLeft, Plus, QrCode, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  ACCESSORY_PRESETS, captureSections, cleanAccessories, leftToDo, MAX_ACCESSORIES, MAX_ACCESSORY_LENGTH, MAX_EXTRA_PHOTOS, MAX_STOP_MARKS,
  onVan, PHOTO_TILES, slotsText, STOP_EBIKE_OPTIONAL, suggestSlots,
  labelChecked as labelState, type StopCapture as Capture, type StopProblem,
} from "@/lib/driverApp/atStop";
import { bikeLine, partyAtStop } from "@/lib/driverApp/road";
import { slotOptions, type RackItem } from "@/lib/driverApp/racks";
import type { DriverStop } from "@/lib/driverApp/stops";
import type { LoadItem } from "@/lib/driverApp/load";
import { toJpeg } from "@/services/issuePhotoService";
import { BikeOutline } from "./BikeOutline";
import { SignatureBox } from "./SignatureBox";
import { CompareSheet } from "./CompareSheet";
import { EbikeChecklist } from "./parts";

/** Shows a photo kept on the phone. */
function Thumb({ blob, alt, className }: { blob: Blob; alt: string; className?: string }) {
  const [url, setUrl] = useState<string>();
  useEffect(() => { const u = URL.createObjectURL(blob); setUrl(u); return () => URL.revokeObjectURL(u); }, [blob]);
  return url ? <img src={url} alt={alt} className={className} /> : null;
}

/** Opens the phone camera and hands back a resized JPEG. */
function usePhoto() {
  const input = useRef<HTMLInputElement>(null);
  const then = useRef<(b: Blob) => void>();
  const take = (onPhoto: (b: Blob) => void) => { then.current = onPhoto; input.current?.click(); };
  const el = (
    <input ref={input} type="file" accept="image/*" capture="environment" className="hidden" aria-hidden tabIndex={-1}
      onChange={async (e) => {
        const f = e.target.files?.[0]; e.target.value = "";
        if (!f) return;
        try { then.current?.(await toJpeg(f)); } catch { toast.error("That photo couldn't be used. Take it again."); }
      }} />
  );
  return { take, el };
}

const Card = ({ title, right, children, tone = "" }: { title: string; right?: string; children: React.ReactNode; tone?: string }) => (
  <section aria-label={title} className={`rounded-2xl border bg-card p-4 ${tone}`}>
    <div className="mb-3 flex items-baseline justify-between gap-3">
      <h3 className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">{title}</h3>
      {right && <span className="font-mono text-base font-extrabold">{right}</span>}
    </div>
    {children}
  </section>
);

export function StopCapture({ stop, number, capture, problems, load, saving, onChange, onScan, onFinish, onBack }: {
  stop: DriverStop; number: number; capture: Capture | undefined; problems: StopProblem[]; load: LoadItem[]; saving: boolean;
  onChange: (change: (c: Capture) => Partial<Capture>) => void;
  onScan: (slotText: string) => void; onFinish: (slots: string[][] | null) => void; onBack: () => void;
}) {
  const pickup = stop.type === "pickup";
  const person = partyAtStop(stop)?.name?.trim() || stop.contactName || "the customer";
  const first = person.split(/\s+/)[0];
  const photo = usePhoto();
  const photos = capture?.photos ?? [];
  const marks = capture?.marks ?? [];
  const earlier = pickup ? [] : stop.earlierMarks ?? [];
  const label = labelState(stop.trackingNumber, capture?.scans ?? []);
  const locked = !pickup && !label; // a delivery starts with the right bike
  const extras = photos.filter((p) => p.slot === "accessories");
  const sixDone = PHOTO_TILES.filter((t) => photos.some((p) => p.slot === t.slot)).length;
  const [comparing, setComparing] = useState(false);
  // What comes with the bike: the usual items plus anything the driver adds; at delivery, the list noted at collection.
  const items = capture?.accessories ?? [];
  const itemChoices = cleanAccessories([...ACCESSORY_PRESETS, ...items]);
  const [newItem, setNewItem] = useState("");
  const has = (list: string[], label: string) => list.some((x) => x.toLowerCase() === label.toLowerCase());
  const flip = (list: string[], label: string, on: boolean) => (on ? cleanAccessories([...list, label]) : list.filter((x) => x.toLowerCase() !== label.toLowerCase()));
  const addItem = () => {
    const label = cleanAccessories([newItem])[0];
    if (!label) return;
    if (items.length >= MAX_ACCESSORIES) { toast.error(`At most ${MAX_ACCESSORIES} items`); return; }
    onChange((c) => ({ accessories: flip(c.accessories ?? [], label, true), accessoriesNone: false }));
    setNewItem("");
  };
  const collected = pickup ? [] : cleanAccessories((stop.collectedItems ?? []).map((i) => i.label));
  const handed = capture?.handed ?? [];

  // The person at the stop is the usual signer; the driver changes the name when someone else signs.
  useEffect(() => {
    if (capture && !capture.signerName && !capture.signature && partyAtStop(stop)?.name) onChange(() => ({ signerName: partyAtStop(stop)!.name!.trim() }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [capture?.key]);

  // Rack spaces for a collected bike: suggested from what is on the van now, changeable by the driver.
  const suggestion = useMemo(() => (pickup ? suggestSlots(load, stop) : []), [pickup, load, stop]);
  const slots = pickup ? capture?.slots ?? suggestion : null;
  const bikes = stop.bikes?.length ? stop.bikes : [{ name: null, type: null, spaces: 1 }];
  const rackItems = (i: number): { all: RackItem[]; me: RackItem } => {
    const mine: RackItem[] = bikes.map((b, j) => ({
      id: `new-${j}`, stop_number: null, bike_type: b.type, spaces: Number(b.spaces ?? 1), slot_codes: slots?.[j] ?? [], unallocated: false, planned: true,
    }));
    return { all: [...onVan(load), ...mine], me: mine[i] };
  };
  const into = slotsText(slots);
  const sections = captureSections(stop, problems);
  const left = leftToDo(problems);

  const setPhoto = (slot: string, replace: boolean) => photo.take((blob) => onChange((c) => ({
    photos: [...(replace ? c.photos.filter((p) => p.slot !== slot) : c.photos), { id: crypto.randomUUID(), slot, blob }],
  })));
  const patchMark = (i: number, p: Partial<Capture["marks"][number]>) => onChange((c) => ({ marks: c.marks.map((m, j) => (j === i ? { ...m, ...p } : m)) }));
  const addMark = (x: number, y: number) => {
    if (locked) return;
    if (marks.length >= MAX_STOP_MARKS) { toast.error(`A bike can have at most ${MAX_STOP_MARKS} marks`); return; }
    onChange((c) => ({ marks: [...c.marks, { x, y, note: "", photos: [] }], damageNone: false }));
  };

  return (
    <div role="dialog" aria-modal="true" aria-label={`${pickup ? "Collect" : "Deliver"}: ${bikeLine(stop)}`} className="fixed inset-0 z-50 flex flex-col bg-background text-foreground">
      {photo.el}
      <header className="bg-primary px-4 pb-3 pt-3 text-primary-foreground">
        <div className="flex items-center gap-3">
          <button type="button" onClick={onBack} aria-label="Back to the job" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-primary-foreground/15"><ChevronLeft className="h-6 w-6" aria-hidden /></button>
          <div className="min-w-0">
            <p className="truncate text-sm opacity-90">Stop {number} · {person}{capture?.paidConfirmedAt ? " · confirmed paid ✓" : ""}</p>
            <h2 className="truncate text-2xl font-extrabold leading-tight">{pickup ? `Collect ${bikeLine(stop)}` : `Deliver to ${person}`}</h2>
            {!pickup && <p className="truncate text-sm opacity-90">{bikeLine(stop)}{stop.slots?.length ? ` · from space ${stop.slots.join(" + ")}` : ""}</p>}
          </div>
        </div>
        <ol className="mt-3 flex gap-1.5" aria-label="Progress">
          {sections.map((s, i) => (
            <li key={`${s.step}-${i}`} className="flex-1">
              <span className={`block h-1.5 rounded-full ${s.done ? "bg-primary-foreground" : "bg-primary-foreground/30"}`} />
              <span className="mt-1 block text-center text-xs font-bold">{s.label}{s.done ? " ✓" : ""}</span>
            </li>
          ))}
        </ol>
      </header>

      <div className="flex-1 space-y-3 overflow-y-auto p-4">
        {capture?.refused && (
          <p role="alert" className="rounded-2xl border-2 border-destructive bg-card p-4 text-base font-semibold text-destructive">The office didn't accept this stop: {capture.refused}. Put it right and finish again.</p>
        )}

        {!pickup && (
          <section aria-label="Label" className="flex items-center gap-3 rounded-2xl border bg-card p-4">
            <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${label ? "bg-foreground text-background" : "bg-muted"}`}><QrCode className="h-6 w-6" aria-hidden /></span>
            <div className="min-w-0 flex-1">
              <p className="text-lg font-extrabold leading-tight">{label === "scan" ? "Label scanned · right bike" : label ? "Checked by hand · right bike" : "Scan the label first"}</p>
              <p className="text-sm text-muted-foreground">{label ? <><span className="font-mono">{stop.trackingNumber}</span> matches Stop {number}</> : "Nothing else unlocks until the label matches this stop."}</p>
            </div>
            <button type="button" onClick={() => onScan("")} className={label ? "min-h-11 shrink-0 text-base font-bold underline" : "h-12 shrink-0 rounded-xl bg-primary px-4 text-base font-extrabold text-primary-foreground"}>{label ? "Rescan" : "Scan"}</button>
          </section>
        )}

        <fieldset disabled={locked} className={`space-y-3 ${locked ? "opacity-50" : ""}`}>
          {stop.needsPayment && capture?.paidConfirmedAt && (
            <p className="flex items-center gap-3 rounded-2xl border-2 border-primary bg-secondary p-4">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground"><Check className="h-6 w-6" aria-hidden /></span>
              <span><span className="block text-xs font-extrabold uppercase tracking-wider text-primary">Paid before {pickup ? "collection" : "handover"} · confirmed</span>
                <span className="block text-lg font-extrabold">Seller confirmed paid in full</span>
                <span className="block text-sm text-muted-foreground">Marked by you at {format(new Date(capture.paidConfirmedAt), "HH:mm")}</span></span>
            </p>
          )}

          {stop.ebike && (
            <section aria-label="E-bike handover" className="rounded-2xl border-2 border-driver-ebike bg-card p-4">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-driver-ebike">E-bike {pickup ? "collection" : "handover"} · tick each one</h3>
              <p className="text-base text-muted-foreground">{pickup ? `Check each item is with the bike before you load it.` : `Show ${first} each item as you hand it over.`}</p>
              <EbikeChecklist id={`stop-${stop.orderId}`} value={capture?.ebikeChecks ?? {}} optional={STOP_EBIKE_OPTIONAL} onChange={(v) => onChange(() => ({ ebikeChecks: v as Record<string, boolean> }))} />
            </section>
          )}

          <Card title={pickup ? "Bike photos (6 required)" : "Photos at delivery (6 required)"} right={`${sixDone}/6`}>
            <ul className="grid grid-cols-3 gap-2">
              {PHOTO_TILES.map((t) => {
                const have = photos.find((p) => p.slot === t.slot);
                return (
                  <li key={t.slot}>
                    <button type="button" onClick={() => setPhoto(t.slot, true)} aria-label={`${have ? "Retake" : "Take"} photo: ${t.label}`}
                      className={`relative flex aspect-square w-full flex-col items-center justify-center gap-1 overflow-hidden rounded-xl text-center text-sm font-bold ${have ? "bg-secondary" : "border-2 border-dashed border-foreground/40"}`}>
                      {have ? <Thumb blob={have.blob} alt="" className="absolute inset-0 h-full w-full object-cover" /> : <Camera className="h-7 w-7" aria-hidden />}
                      <span className={have ? "absolute inset-x-0 bottom-0 bg-foreground/75 px-1 py-0.5 text-xs text-background" : ""}>{t.label}</span>
                      {have && <span className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-primary text-primary-foreground"><Check className="h-4 w-4" aria-hidden /></span>}
                    </button>
                  </li>
                );
              })}
            </ul>
            {extras.length > 0 && (
              <ul className="mt-3 grid grid-cols-4 gap-2">
                {extras.map((p, i) => (
                  <li key={p.id} className="relative">
                    <Thumb blob={p.blob} alt={`Extra photo ${i + 1}`} className="aspect-square w-full rounded-lg object-cover" />
                    <button type="button" aria-label={`Remove extra photo ${i + 1}`} onClick={() => onChange((c) => ({ photos: c.photos.filter((x) => x.id !== p.id) }))}
                      className="absolute -right-1 -top-1 flex h-8 w-8 items-center justify-center rounded-full bg-destructive text-destructive-foreground"><Trash2 className="h-4 w-4" aria-hidden /></button>
                  </li>
                ))}
              </ul>
            )}
            {extras.length < MAX_EXTRA_PHOTOS && (
              <button type="button" onClick={() => setPhoto("accessories", false)} className="mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-foreground/40 px-3 text-base font-bold">
                <Plus className="h-5 w-5" aria-hidden />Accessories or other photos (optional, up to {MAX_EXTRA_PHOTOS})
              </button>
            )}
            {!pickup && stop.orderId && (
              <button type="button" onClick={() => setComparing(true)} className="mt-3 flex min-h-12 w-full items-center justify-center rounded-xl bg-secondary px-3 text-base font-extrabold text-primary">
                Compare with collection photos
              </button>
            )}
          </Card>

          <Card title={pickup ? "Existing damage" : "Condition at delivery"} right={marks.length ? `${marks.length} mark${marks.length > 1 ? "s" : ""}` : undefined}>
            <p className="mb-2 text-base text-muted-foreground">Tap the bike where a mark is.{earlier.length ? ` Grey marks were noted earlier.` : ""}</p>
            <BikeOutline onAdd={addMark} marks={[
              ...earlier.map((m, i) => ({ x: Number(m.x), y: Number(m.y), label: String(i + 1), isNew: false })),
              ...marks.map((m, i) => ({ x: m.x, y: m.y, label: String(earlier.length + i + 1), isNew: true })),
            ]} />
            {earlier.length > 0 && (
              <ul className="mt-2 space-y-1">
                {earlier.map((m, i) => (
                  <li key={i} className="flex items-start gap-2 text-base"><span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-muted-foreground text-sm font-extrabold text-card">{i + 1}</span>
                    <span>{m.note} <span className="text-sm text-muted-foreground">· noted earlier</span></span></li>
                ))}
              </ul>
            )}
            <ul className="mt-3 space-y-3">
              {marks.map((m, i) => (
                <li key={i} className="space-y-2 rounded-xl border-2 border-destructive p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 text-base font-extrabold"><span className="flex h-7 w-7 items-center justify-center rounded-full bg-destructive text-sm text-destructive-foreground">{earlier.length + i + 1}</span>{pickup ? "Mark" : "New mark"}</span>
                    <button type="button" className="flex min-h-11 items-center gap-1 text-base font-bold underline" onClick={() => onChange((c) => ({ marks: c.marks.filter((_, j) => j !== i) }))} aria-label={`Remove mark ${earlier.length + i + 1}`}><Trash2 className="h-4 w-4" aria-hidden />Remove</button>
                  </div>
                  <label htmlFor={`stop-mark-${i}`} className="block text-sm font-bold">What is it?</label>
                  <Textarea id={`stop-mark-${i}`} value={m.note} maxLength={500} onChange={(e) => patchMark(i, { note: e.target.value })}
                    placeholder="e.g. scratch, top tube, about 2 cm" className="min-h-16 bg-card text-base" />
                  <div className="flex flex-wrap items-center gap-2">
                    {m.photos.map((p, j) => <Thumb key={p.id} blob={p.blob} alt={`Close-up ${j + 1} of mark ${earlier.length + i + 1}`} className="h-16 w-16 rounded-lg object-cover" />)}
                    {m.photos.length < 2 && (
                      <button type="button" onClick={() => photo.take((blob) => onChange((c) => ({ marks: c.marks.map((x, j) => (j === i ? { ...x, photos: [...x.photos, { id: crypto.randomUUID(), blob }] } : x)) })))}
                        className="flex h-12 items-center gap-2 rounded-xl border-2 border-foreground/40 px-3 text-base font-bold"><Camera className="h-5 w-5" aria-hidden />Close-up photo</button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
            <label htmlFor="stop-no-damage" className={`mt-3 flex min-h-12 items-center gap-3 text-lg font-bold ${marks.length ? "opacity-50" : "cursor-pointer"}`}>
              <input id="stop-no-damage" type="checkbox" className="h-7 w-7 accent-[hsl(var(--primary))]" disabled={marks.length > 0}
                checked={marks.length === 0 && !!capture?.damageNone} onChange={(e) => onChange(() => ({ damageNone: e.target.checked }))} />
              {pickup ? "No damage to note" : "Same condition as at collection, no new damage"}
            </label>
          </Card>

          {pickup && (
            <Card title="What's with the bike" right={items.length ? String(items.length) : undefined}>
              <p className="mb-2 text-base text-muted-foreground">Tick everything that comes with the bike. {first} sees this list before signing, and it's ticked off again at delivery.</p>
              <ul className="grid grid-cols-2 gap-x-2">
                {itemChoices.map((label, i) => (
                  <li key={label}>
                    <label htmlFor={`stop-item-${i}`} className="flex min-h-12 cursor-pointer items-center gap-3 text-base font-bold">
                      <input id={`stop-item-${i}`} type="checkbox" className="h-6 w-6 shrink-0 accent-[hsl(var(--primary))]" checked={has(items, label)}
                        onChange={(e) => onChange((c) => ({ accessories: flip(c.accessories ?? [], label, e.target.checked), accessoriesNone: false }))} />
                      <span className="min-w-0 break-words">{label}</span>
                    </label>
                  </li>
                ))}
              </ul>
              <label htmlFor="stop-item-new" className="mt-2 block text-sm font-bold">Add an item not on the list</label>
              <div className="mt-1 flex gap-2">
                <Input id="stop-item-new" value={newItem} maxLength={MAX_ACCESSORY_LENGTH} autoComplete="off" placeholder="e.g. child seat" onChange={(e) => setNewItem(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addItem(); } }} className="h-12 min-w-0 flex-1 bg-card text-base" />
                <button type="button" onClick={addItem} disabled={!newItem.trim()} className="h-12 shrink-0 rounded-xl border-2 border-foreground/40 px-4 text-base font-bold disabled:opacity-50">Add</button>
              </div>
              <label htmlFor="stop-items-none" className={`mt-3 flex min-h-12 items-center gap-3 text-lg font-bold ${items.length ? "opacity-50" : "cursor-pointer"}`}>
                <input id="stop-items-none" type="checkbox" className="h-7 w-7 accent-[hsl(var(--primary))]" disabled={items.length > 0}
                  checked={items.length === 0 && !!capture?.accessoriesNone} onChange={(e) => onChange(() => ({ accessoriesNone: e.target.checked }))} />
                Nothing else with the bike
              </label>
            </Card>
          )}

          {!pickup && collected.length > 0 && (
            <Card title="Hand over with the bike" right={`${collected.filter((l) => has(handed, l)).length}/${collected.length}`}>
              <p className="mb-2 text-base text-muted-foreground">Noted when the bike was collected. Tick each one as you hand it to {first}. Anything left unticked is flagged to the office.</p>
              <ul>
                {collected.map((label, i) => (
                  <li key={label}>
                    <label htmlFor={`stop-handed-${i}`} className="flex min-h-12 cursor-pointer items-center gap-3 text-lg font-bold">
                      <input id={`stop-handed-${i}`} type="checkbox" className="h-7 w-7 shrink-0 accent-[hsl(var(--primary))]" checked={has(handed, label)}
                        onChange={(e) => onChange((c) => ({ handed: flip(c.handed ?? [], label, e.target.checked) }))} />
                      {label}
                    </label>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <Card title={pickup ? "Customer signs" : "Received by"}>
            <p className="mb-2 text-base text-muted-foreground">
              {pickup ? `${first} confirms the bike, the damage and the items noted above are correct.` : `${first} confirms the bike has arrived as shown above.`}
            </p>
            <SignatureBox key={capture?.key ?? "new"} label={`Signature of ${person}`} value={capture?.signature ?? null} onChange={(v) => onChange(() => ({ signature: v }))} />
            <label htmlFor="stop-signer" className="mt-3 block text-base font-bold">Name</label>
            <Input id="stop-signer" value={capture?.signerName ?? ""} maxLength={120} autoComplete="off" onChange={(e) => onChange(() => ({ signerName: e.target.value }))}
              className="mt-1 h-14 bg-card text-lg" />
          </Card>

          {pickup && (
            <Card title="Rack space">
              <ul className="space-y-2">
                {bikes.map((b, i) => {
                  const { all, me } = rackItems(i);
                  const options = slotOptions(all, me);
                  const current = (slots?.[i] ?? []).join("+");
                  return (
                    <li key={i} className="flex items-center justify-between gap-3">
                      <span className="flex min-w-0 items-center gap-2 text-base font-bold"><Bike className="h-5 w-5 shrink-0" aria-hidden /><span className="truncate">{b.name || b.type || "Bike"}</span></span>
                      <select aria-label={`Rack space for ${b.name || b.type || "bike"}`} value={current}
                        onChange={(e) => onChange(() => ({ slots: bikes.map((_, j) => (j === i ? (e.target.value ? e.target.value.split("+") : []) : slots?.[j] ?? [])) }))}
                        className="h-12 w-32 rounded-lg border-2 border-primary bg-card px-1 text-center font-mono text-base font-extrabold text-primary">
                        {current && !options.some((o) => o.join("+") === current) && <option value={current}>{current.replace("+", " + ")}</option>}
                        <option value="">No rack space</option>
                        {options.map((o) => <option key={o.join("+")} value={o.join("+")}>{o.join(" + ")}</option>)}
                      </select>
                    </li>
                  );
                })}
              </ul>
            </Card>
          )}
        </fieldset>
      </div>

      {comparing && stop.orderId && <CompareSheet orderId={stop.orderId} bike={bikeLine(stop)} onClose={() => setComparing(false)} />}

      <footer className="space-y-2 border-t bg-card p-4">
        {pickup && (
          <button type="button" onClick={() => onScan(into)} className={`flex h-14 w-full items-center justify-center gap-2 rounded-xl text-lg font-extrabold ${label ? "bg-secondary text-primary" : "bg-foreground text-background"}`}>
            {label ? <Check className="h-5 w-5" aria-hidden /> : <QrCode className="h-5 w-5" aria-hidden />}
            {label ? (label === "scan" ? "Label scanned · right bike" : "Label checked by hand") : `Scan label as it goes into ${into || "the van"}`}
          </button>
        )}
        <button type="button" disabled={problems.length > 0 || saving} onClick={() => onFinish(slots)}
          className="h-14 w-full rounded-xl bg-primary text-lg font-extrabold text-primary-foreground disabled:bg-muted disabled:text-muted-foreground">
          {saving ? "Saving…" : pickup ? `Collected · loaded into ${into || "the van"}` : "Complete delivery"}
        </button>
        {left && <p className="text-center text-base text-muted-foreground" aria-live="polite">{left}</p>}
      </footer>
    </div>
  );
}
