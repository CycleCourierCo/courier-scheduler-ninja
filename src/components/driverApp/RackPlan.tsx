// Top-down plan of the van: cab at the top, racks A and B facing the side door, two floor spots, rack C across the rear doors.
import { FLOOR_SLOTS, SLOTS_PER_RACK } from "@/lib/driverApp/racks";
import type { LoadItem } from "@/lib/driverApp/load";
import { bikeName } from "./parts";

const where = (i: LoadItem) => (i.source === "collected_today" ? "collected" : `Stop ${i.stop_number ?? "?"}`);
const rackCodes = (rack: string) => Array.from({ length: SLOTS_PER_RACK }, (_, i) => `${rack}${i + 1}`);

function Slot({ code, item }: { code: string; item?: LoadItem }) {
  const tone = !item ? "border-dashed border-foreground/30 text-muted-foreground"
    : item.source === "other_driver" ? "border-driver-warn-foreground bg-driver-warn text-driver-warn-foreground"
    : "border-primary bg-secondary text-foreground";
  return (
    <div className={`flex min-h-14 flex-col items-center justify-center rounded-lg border-2 p-1 text-center ${tone}`}
      aria-label={item ? `${code}: ${bikeName(item)}, ${where(item)}` : `${code}: free`}>
      <span className="font-mono text-base font-extrabold leading-none">{code}</span>
      <span className="text-xs font-semibold">{item ? where(item) : "free"}</span>
      {item && (item.driver_checked_at || item.loader_checked_at) && (
        <span className="text-[11px] font-bold leading-none">{item.loader_checked_at ? "checked" : "loaded"}</span>
      )}
    </div>
  );
}

const Label = ({ children }: { children: React.ReactNode }) => (
  <p className="mb-1 text-xs font-bold uppercase tracking-wide text-muted-foreground">{children}</p>
);

export function RackPlan({ items }: { items: LoadItem[] }) {
  const at = (code: string) => items.find((i) => i.slot_codes.includes(code));
  const loose = items.filter((i) => i.slot_codes.length === 0);
  const rack = (name: string) => (
    <div className="grid grid-cols-4 gap-1.5">{rackCodes(name).map((c) => <Slot key={c} code={c} item={at(c)} />)}</div>
  );
  return (
    <section aria-label="Van plan" className="rounded-xl border bg-card p-3">
      <div className="rounded-2xl border-2 border-foreground/50 p-2">
        <p className="rounded-t-xl bg-muted py-1.5 text-center text-xs font-bold uppercase tracking-wide">Cab · front of van</p>
        <div className="mt-2 flex gap-2">
          <div className="min-w-0 flex-1 space-y-2">
            <div><Label>Rack A · facing the side door</Label>{rack("A")}</div>
            <div><Label>Rack B · facing the side door</Label>{rack("B")}</div>
          </div>
          <div role="img" aria-label="Side loading door" className="flex w-7 shrink-0 items-center justify-center rounded-md border-2 border-dashed border-primary text-primary">
            <span aria-hidden className="text-[11px] font-bold uppercase tracking-wide [writing-mode:vertical-rl]">Side door</span>
          </div>
        </div>
        <div className="mt-2">
          <Label>Floor · between the racks</Label>
          <div className="grid grid-cols-4 gap-1.5">
            <div className="col-span-2 col-start-2 grid grid-cols-2 gap-1.5">{FLOOR_SLOTS.map((c) => <Slot key={c} code={c} item={at(c)} />)}</div>
          </div>
        </div>
        <div className="mt-2"><Label>Rack C · across the back</Label>{rack("C")}</div>
        <p className="mt-2 rounded-b-xl bg-muted py-1.5 text-center text-xs font-bold uppercase tracking-wide">Rear doors</p>
      </div>
      {loose.length > 0 && (
        <div className="mt-3">
          <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">No rack or floor space</p>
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
