// 02c Damage on receipt: new marks on the bike outline, each with a close-up, a whole-bike photo and a note.
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { Camera, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { MAX_MARKS, markError, type DamageMark, type LoadItem } from "@/lib/driverApp/load";
import { slotLabel } from "@/lib/driverApp/racks";
import { getItemHistory, reportHandoverDamage } from "@/services/driverYardService";
import { deleteYardDamage, listYardDamage, putYardDamage, yardDamageKey } from "@/lib/driverApp/stopStore";
import { BikeOutline } from "./BikeOutline";
import { CompareSheet } from "./CompareSheet";
import { bikeName, Chip, Sheet } from "./parts";

const WHAT: Record<string, string> = {
  bay: "Put in bay", bay_override: "Bay changed", unload: "Taken off a van", taken_out: "Taken out of bay", undo_taken_out: "Put back in bay",
  load_van: "Loaded onto a van", van_tick: "Loaded onto a van", loader_check: "Checked by loader",
  damage_check_none: "Checked: no damage", damage_check_photos: "Damage photos taken", damage_marks: "Damage marked",
};

function PhotoButton({ label, file, onPick }: { label: string; file: File | null; onPick: (f: File) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button type="button" variant={file ? "secondary" : "outline"} className="h-12 flex-1 text-base" onClick={() => ref.current?.click()}>
        <Camera className="h-5 w-5" aria-hidden />{label}{file ? " ✓" : ""}
      </Button>
      <input ref={ref} type="file" accept="image/*" capture="environment" className="hidden" aria-label={`${label} photo`}
        onChange={(e) => { const f = e.target.files?.[0]; if (f) onPick(f); e.target.value = ""; }} />
    </>
  );
}

const asFile = (b: Blob | null) => (b ? (b instanceof File ? b : new File([b], "photo.jpg", { type: b.type || "image/jpeg" })) : null);

export function DamageSheet({ item, driverId, via, onReported, onClose }: {
  item: LoadItem; driverId: string;
  /** How the bike was found on the list, so the tick that follows the report is recorded the same way. */
  via: "scan" | "manual"; onReported: () => void; onClose: () => void;
}) {
  const [marks, setMarks] = useState<DamageMark[]>([]);
  const [comparing, setComparing] = useState(false);
  // A report that was started is kept on the phone until it is sent, so a reload or a closed app doesn't lose the photos.
  const key = yardDamageKey(driverId, item.id);
  const [restored, setRestored] = useState(false);
  useEffect(() => {
    let live = true;
    listYardDamage(driverId)
      .then((all) => {
        const mine = all.find((d) => d.key === key);
        if (live && mine?.marks.length) setMarks(mine.marks.map((m) => ({ x: m.x, y: m.y, note: m.note, closeUp: asFile(m.closeUp), wholeBike: asFile(m.wholeBike) })));
      })
      .catch(() => undefined)
      .finally(() => { if (live) setRestored(true); });
    return () => { live = false; };
  }, [driverId, key]);
  useEffect(() => {
    if (!restored) return;
    const work = marks.length
      ? putYardDamage({ key, driverId, itemId: item.id, via, updatedAt: new Date().toISOString(), marks })
      : deleteYardDamage(key);
    work.catch(() => undefined);
  }, [marks, restored, key, driverId, item.id, via]);
  const [saving, setSaving] = useState(false);
  const uploaded = useRef(new Map<File, string>());
  const history = useQuery({ queryKey: ["van-item-history", item.id], queryFn: () => getItemHistory(item.id) });
  const earlier = history.data?.earlier_marks ?? [];
  const from = item.source === "other_driver" ? item.from_holder_name || "another driver" : "the depot";

  const add = (x: number, y: number) => {
    if (marks.length >= MAX_MARKS) { toast.error(`A bike can have at most ${MAX_MARKS} new marks`); return; }
    setMarks((m) => [...m, { x, y, note: "", closeUp: null, wholeBike: null }]);
  };
  const patch = (i: number, p: Partial<DamageMark>) => setMarks((m) => m.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const problem = marks.length === 0 ? "Tap the bike outline where the new mark is" : marks.map(markError).find(Boolean) ?? null;

  const save = async () => {
    if (problem) { toast.error(problem); return; }
    setSaving(true);
    try {
      await reportHandoverDamage(item, marks, uploaded.current);
      await deleteYardDamage(key).catch(() => undefined);
      toast.success("Damage reported to the office");
      onReported();
    } catch (e) { toast.error((e as Error).message); }
    setSaving(false);
  };

  return (
    <Sheet title="Damage on receipt" onClose={onClose}
      footer={<Button className="h-14 w-full text-lg font-bold" disabled={saving} onClick={save}>
        {saving ? "Sending…" : `Report & load into ${slotLabel(item)}`}
      </Button>}>
      <div className="space-y-4">
        <div>
          <p className="text-lg font-extrabold">{bikeName(item)}</p>
          <p className="text-base text-muted-foreground">From {from} · <span className="font-mono">{item.tracking_number}</span></p>
        </div>
        <BikeOutline onAdd={add} marks={[
          ...earlier.map((m, i) => ({ x: Number(m.x), y: Number(m.y), label: String(i + 1), isNew: false })),
          ...marks.map((m, i) => ({ x: m.x, y: m.y, label: String(earlier.length + i + 1), isNew: true })),
        ]} />
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">Tap the outline where each new mark is.</p>
          <Button type="button" variant="outline" className="h-12 shrink-0" onClick={() => add(0.5, 0.5)}>Add a mark</Button>
        </div>

        <Button type="button" variant="outline" className="h-12 w-full text-base" onClick={() => setComparing(true)}>Compare with collection photos</Button>
        {comparing && <CompareSheet orderId={item.order_id} bike={bikeName(item)} onClose={() => setComparing(false)} />}

        {earlier.length > 0 && (
          <ul className="space-y-2">
            {earlier.map((m, i) => (
              <li key={i} className="flex items-start gap-3 rounded-lg border bg-card p-3">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-muted-foreground text-sm font-extrabold text-card">{i + 1}</span>
                <div><p className="text-base">{m.note}</p><Chip>Noted earlier{m.by ? ` by ${m.by}` : ""}</Chip></div>
              </li>
            ))}
          </ul>
        )}

        <ul className="space-y-3">
          {marks.map((m, i) => (
            <li key={i} className="space-y-2 rounded-lg border-2 border-destructive bg-card p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-destructive text-sm font-extrabold text-destructive-foreground">{earlier.length + i + 1}</span>
                  <Chip tone="bad">New</Chip>
                </div>
                <Button type="button" variant="ghost" className="h-12" onClick={() => setMarks((x) => x.filter((_, j) => j !== i))} aria-label={`Remove mark ${earlier.length + i + 1}`}>
                  <Trash2 className="h-5 w-5" aria-hidden />Remove
                </Button>
              </div>
              <div className="flex gap-2">
                <PhotoButton label="Close-up" file={m.closeUp} onPick={(f) => patch(i, { closeUp: f })} />
                <PhotoButton label="Whole bike" file={m.wholeBike} onPick={(f) => patch(i, { wholeBike: f })} />
              </div>
              <label htmlFor={`mark-note-${i}`} className="block text-sm font-bold">What is it?</label>
              <Textarea id={`mark-note-${i}`} value={m.note} maxLength={500} onChange={(e) => patch(i, { note: e.target.value })}
                placeholder="e.g. torn bar tape, left drop" className="min-h-20 bg-card text-base" />
            </li>
          ))}
        </ul>

        <section aria-label="Who had this bike">
          <h3 className="text-sm font-bold uppercase tracking-wide text-muted-foreground">Who had this bike</h3>
          {history.isLoading && <div className="mt-2 h-16 animate-pulse rounded-lg bg-muted" />}
          {history.isError && (
            <p className="mt-2 text-sm">Couldn't load the history. <button type="button" className="h-12 font-bold underline" onClick={() => history.refetch()}>Retry</button></p>
          )}
          {history.data && history.data.timeline.length === 0 && <p className="mt-2 text-sm text-muted-foreground">No scans recorded for this bike yet.</p>}
          <ol className="mt-2 space-y-2">
            {(history.data?.timeline ?? []).map((t, i) => (
              <li key={i} className="flex gap-3 text-sm">
                <span className="w-24 shrink-0 font-mono text-muted-foreground">{format(new Date(t.at), "d MMM HH:mm")}</span>
                <span><span className="font-semibold">{WHAT[t.what] ?? t.what}</span>{t.detail && t.what !== "damage_marks" ? ` · ${t.detail}` : ""}{t.who ? ` · ${t.who}` : ""}</span>
              </li>
            ))}
          </ol>
        </section>
        <p className="text-sm text-muted-foreground">New marks are logged against whoever had the bike last, and sent to the office.</p>
      </div>
    </Sheet>
  );
}
