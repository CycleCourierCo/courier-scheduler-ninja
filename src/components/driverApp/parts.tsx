// Small shared pieces of the in-house driver app screens.
import type { ReactNode } from "react";
import { Check } from "lucide-react";
import { EBIKE_CHECKS, type EbikeChecks, type LoadItem } from "@/lib/driverApp/load";
import { slotLabel, slotOptions, type RackItem } from "@/lib/driverApp/racks";

/** Full-screen panel that stays inside the driver look (no portal). */
export function Sheet({ title, onClose, dark, children, footer }: { title: string; onClose: () => void; dark?: boolean; children: ReactNode; footer?: ReactNode }) {
  return (
    <div role="dialog" aria-modal="true" aria-label={title}
      className={`fixed inset-0 z-50 flex flex-col ${dark ? "bg-foreground text-background" : "bg-background text-foreground"}`}>
      <header className="flex items-center justify-between gap-3 px-4 py-3">
        <h2 className="text-xl font-extrabold">{title}</h2>
        <button type="button" onClick={onClose} className="h-12 min-w-12 rounded-lg px-3 text-base font-bold underline">Close</button>
      </header>
      <div className="flex-1 overflow-y-auto px-4 pb-4">{children}</div>
      {footer && <footer className="border-t border-border/40 p-4">{footer}</footer>}
    </div>
  );
}

export const Chip = ({ tone = "plain", children }: { tone?: "plain" | "warn" | "ebike" | "ok" | "bad" | "dark"; children: ReactNode }) => {
  const tones = {
    plain: "bg-muted text-foreground", warn: "bg-driver-warn text-driver-warn-foreground",
    ebike: "bg-driver-ebike-tint text-driver-ebike", ok: "bg-secondary text-primary", bad: "bg-destructive text-destructive-foreground", dark: "bg-foreground text-background",
  };
  return <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-bold ${tones[tone]}`}>{children}</span>;
};

export const bikeName = (i: Pick<LoadItem, "bike" | "bike_index" | "bike_count">) =>
  `${i.bike || "Bike"}${i.bike_count > 1 ? ` (${i.bike_index + 1} of ${i.bike_count})` : ""}`;

/** The four e-bike items, each a 48px tick row. */
export function EbikeChecklist({ id, value, onChange, disabled, optional = [] }: {
  id: string; value: EbikeChecks; onChange: (v: EbikeChecks) => void; disabled?: boolean;
  /** Extra items that are asked for but never required. */
  optional?: ReadonlyArray<{ key: string; label: string }>;
}) {
  const ticks = value as Record<string, boolean | undefined>;
  return (
    <fieldset className="mt-3 rounded-lg bg-driver-ebike-tint p-2" disabled={disabled}>
      <legend className="px-1 text-sm font-bold text-driver-ebike">E-bike: tick each item</legend>
      {EBIKE_CHECKS.map((c) => (
        <label key={c.key} htmlFor={`${id}-${c.key}`} className="flex min-h-12 cursor-pointer items-center gap-3 rounded-md px-2 text-base font-semibold text-driver-ebike">
          <input id={`${id}-${c.key}`} type="checkbox" className="h-6 w-6 accent-[hsl(var(--driver-ebike))]"
            checked={value[c.key] === true} onChange={(e) => onChange({ ...value, [c.key]: e.target.checked })} />
          {c.label}
        </label>
      ))}
      {optional.map((c) => (
        <label key={c.key} htmlFor={`${id}-${c.key}`} className="flex min-h-12 cursor-pointer items-center gap-3 rounded-md px-2 text-base font-semibold text-driver-ebike">
          <input id={`${id}-${c.key}`} type="checkbox" className="h-6 w-6 accent-[hsl(var(--driver-ebike))]"
            checked={ticks[c.key] === true} onChange={(e) => onChange({ ...value, [c.key]: e.target.checked } as EbikeChecks)} />
          <span>{c.label} <span className="font-normal">(if there is one)</span></span>
        </label>
      ))}
    </fieldset>
  );
}

/** Rack space shown large; tapping it lets the driver or loader move the bike to another free space. */
export function SlotPicker({ items, item, onChange, disabled }: { items: RackItem[]; item: RackItem & { bike?: string | null }; onChange: (slots: string[]) => void; disabled?: boolean }) {
  const options = slotOptions(items, item);
  const current = item.slot_codes.join("+");
  return (
    <label className="flex shrink-0 flex-col items-end text-xs font-semibold text-muted-foreground">
      <span className="sr-only">Rack space</span>
      <select aria-label={`Rack space for ${item.bike || "bike"}`} disabled={disabled} value={current}
        onChange={(e) => onChange(e.target.value ? e.target.value.split("+") : [])}
        className="h-12 w-[6.5rem] rounded-lg border-2 border-primary bg-card px-1 text-center font-mono text-base font-extrabold text-primary disabled:opacity-70">
        {current && !options.some((o) => o.join("+") === current) && <option value={current}>{slotLabel(item)}</option>}
        <option value="">No space</option>
        {options.map((o) => <option key={o.join("+")} value={o.join("+")}>{o.join(" + ")}</option>)}
      </select>
    </label>
  );
}

/** Big square tick box used on loading and check lists. */
export function TickBox({ done, label, onClick, disabled }: { done: boolean; label: string; onClick?: () => void; disabled?: boolean }) {
  return (
    <button type="button" aria-label={label} aria-pressed={done} disabled={disabled || done} onClick={onClick}
      className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border-2 ${done ? "border-primary bg-primary text-primary-foreground" : "border-foreground/40 bg-card"} disabled:cursor-default`}>
      {done && <Check className="h-7 w-7" aria-hidden />}
    </button>
  );
}

export function ProgressBar({ label, done, total }: { label: string; done: number; total: number }) {
  return (
    <div>
      <div className="flex justify-between text-sm font-bold"><span>{label}</span><span className="font-mono">{done}/{total}</span></div>
      <div className="mt-1 h-3 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={total} aria-valuenow={done}>
        <div className="h-full rounded-full bg-primary transition-all" style={{ width: total ? `${(done / total) * 100}%` : "0%" }} />
      </div>
    </div>
  );
}
