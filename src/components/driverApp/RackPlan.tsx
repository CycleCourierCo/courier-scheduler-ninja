// Top-down plan of the van: racks A and B along the wall facing the side door, rack C at the back.
import { RACKS, SLOTS_PER_RACK } from "@/lib/driverApp/racks";
import type { LoadItem } from "@/lib/driverApp/load";
import { bikeName } from "./parts";

const where = (i: LoadItem) => (i.source === "collected_today" ? "collected" : `Stop ${i.stop_number ?? "?"}`);

function Slot({ code, item }: { code: string; item?: LoadItem }) {
  const tone = !item ? "border-dashed border-foreground/30 text-muted-foreground"
    : item.source === "other_driver" ? "border-driver-warn-foreground bg-driver-warn text-driver-warn-foreground"
    : "border-primary bg-secondary text-foreground";
  return (
    <div className={`flex min-h-16 flex-col items-center justify-center rounded-lg border-2 p-1 text-center ${tone}`}
      aria-label={item ? `${code}: ${bikeName(item)}, ${where(item)}` : `${code}: free`}>
      <span className="font-mono text-base font-extrabold">{code}</span>
      <span className="text-xs font-semibold">{item ? where(item) : "free"}</span>
      {item && (item.driver_checked_at || item.loader_checked_at) && (
        <span className="text-[11px] font-bold">{item.loader_checked_at ? "checked" : "loaded"}</span>
      )}
    </div>
  );
}

export function RackPlan({ items }: { items: LoadItem[] }) {
  const at = (code: string) => items.find((i) => i.slot_codes.includes(code));
  const loose = items.filter((i) => i.slot_codes.length === 0);
  const row = (rack: string) => (
    <div key={rack}>
      <p className="mb-1 text-xs font-bold uppercase tracking-wide text-muted-foreground">Rack {rack}{rack === "C" ? " · back, by the rear doors" : " · side door"}</p>
      <div className="grid grid-cols-4 gap-2">
        {Array.from({ length: SLOTS_PER_RACK }, (_, i) => `${rack}${i + 1}`).map((c) => <Slot key={c} code={c} item={at(c)} />)}
      </div>
    </div>
  );
  return (
    <section aria-label="Van rack plan" className="rounded-xl border bg-card p-3">
      <p className="rounded-md bg-muted py-1 text-center text-xs font-bold uppercase tracking-wide">Cab</p>
      <div className="mt-3 space-y-3">{RACKS.map(row)}</div>
      <p className="mt-3 rounded-md bg-muted py-1 text-center text-xs font-bold uppercase tracking-wide">Rear doors</p>
      {loose.length > 0 && (
        <div className="mt-3">
          <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">No rack space</p>
          <ul className="mt-1 space-y-1 text-sm">{loose.map((i) => <li key={i.id}>{bikeName(i)} · {where(i)}</li>)}</ul>
        </div>
      )}
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs font-semibold">
        <li className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm border-2 border-primary bg-secondary" />From depot</li>
        <li className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm border-2 border-driver-warn-foreground bg-driver-warn" />From another driver</li>
        <li className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm border-2 border-dashed border-foreground/30" />Free</li>
      </ul>
    </section>
  );
}
