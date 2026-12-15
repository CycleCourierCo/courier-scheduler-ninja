// 01 Start shift: the route summary, and a start button that only works in the yard.
import { Lock, MapPin, MapPinOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { distanceLabel, yardState, type Position } from "@/lib/driverApp/yard";
import type { YardDay } from "@/services/driverYardService";
import { Chip } from "./parts";

const greeting = (h: number) => (h < 12 ? "Morning" : h < 18 ? "Afternoon" : "Evening");

export function StartShift({ day, name, pos, posError, busy, onStart }: {
  day: YardDay; name?: string | null; pos: Position | null; posError: "denied" | "unavailable" | null; busy: boolean; onStart: () => void;
}) {
  const yard = yardState(day.yard, pos);
  const load = day.load ?? [];
  const fromDrivers = load.filter((i) => i.source === "other_driver").length;
  const ebikes = load.filter((i) => i.is_ebike).length;
  const c = day.counts;
  const yardName = day.yard?.name ?? "the yard";
  return (
    <div className="space-y-4">
      <div>
        <p className="text-sm font-bold uppercase tracking-wide text-primary">The Cycle Courier Co. · Driver</p>
        <h1 className="text-3xl font-extrabold">{greeting(new Date().getHours())}{name ? `, ${name.split(" ")[0]}` : ""}</h1>
      </div>

      <div role="status" className={`flex items-center gap-3 rounded-xl border-2 p-3 text-base font-semibold ${yard.inside ? "border-primary bg-secondary" : "border-driver-warn-foreground bg-driver-warn text-driver-warn-foreground"}`}>
        {yard.inside ? <MapPin className="h-6 w-6 shrink-0" aria-hidden /> : <MapPinOff className="h-6 w-6 shrink-0" aria-hidden />}
        <span>
          {yard.inside ? `${yardName}${day.yard?.postcode ? `, ${day.yard.postcode}` : ""} · location confirmed`
            : posError === "denied" ? "Location is switched off. Turn it on for this app to start your shift."
            : yard.distance != null ? `You're ${distanceLabel(yard.distance)} from ${yardName}. Start your shift when you arrive.`
            : posError ? "Can't find your location. Move outside and check location is on."
            : "Finding your location…"}
        </span>
      </div>

      <section className="rounded-xl border bg-card p-4" aria-label="Today's route">
        <p className="text-sm font-bold uppercase tracking-wide text-muted-foreground">Today's route</p>
        <h2 className="mt-1 text-2xl font-extrabold">{day.route_name}</h2>
        <p className="text-base">Van <span className="font-mono font-bold">{day.registration || "not set"}</span></p>
        <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
          {[["Deliveries", c?.deliveries ?? 0], ["Collections", c?.collections ?? 0], ["Part-ex", c?.swaps ?? 0]].map(([k, v]) => (
            <div key={k} className="rounded-lg bg-muted p-2"><dd className="font-mono text-2xl font-extrabold">{v}</dd><dt className="text-xs font-semibold">{k}</dt></div>
          ))}
        </dl>
        {(day.first_time || day.last_time) && (
          <p className="mt-3 text-base">
            {day.first_time && <>First stop <span className="font-mono font-bold">{day.first_time}</span></>}
            {day.first_time && day.last_time && " · "}
            {day.last_time && <>last stop about <span className="font-mono font-bold">{day.last_time}</span></>}
          </p>
        )}
        <p className="mt-3 flex items-center gap-2 rounded-lg bg-muted p-3 text-sm font-semibold">
          <Lock className="h-4 w-4 shrink-0" aria-hidden />Your stop list unlocks when you start the route here in the yard.
        </p>
      </section>

      <section className="rounded-xl border bg-card p-4" aria-label="To load">
        <p className="text-sm font-bold uppercase tracking-wide text-muted-foreground">To load</p>
        <p className="mt-1 text-xl font-extrabold">{load.length} bike{load.length === 1 ? "" : "s"}</p>
        {load.length > 0 && <p className="text-base">{load.length - fromDrivers} from the depot{fromDrivers ? `, ${fromDrivers} from other drivers` : ""}</p>}
        {ebikes > 0 && <p className="mt-2 rounded-lg bg-driver-ebike-tint p-2 text-sm font-semibold text-driver-ebike">{ebikes} e-bike{ebikes === 1 ? "" : "s"}: check the charger and keys are with {ebikes === 1 ? "it" : "each one"}.</p>}
      </section>

      {!!c && (c.paid_collection > 0 || c.ebay > 0 || c.swaps > 0) && (
        <section aria-label="Heads-up">
          <p className="text-sm font-bold uppercase tracking-wide text-muted-foreground">Heads-up</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {c.paid_collection > 0 && <Chip tone="warn">{c.paid_collection} × check paid before collecting</Chip>}
            {c.ebay > 0 && <Chip tone="warn">{c.ebay} × eBay code</Chip>}
            {c.swaps > 0 && <Chip tone="warn">{c.swaps} × part-ex</Chip>}
          </div>
        </section>
      )}

      <Button className="h-14 w-full text-lg font-bold" disabled={!yard.inside || busy} onClick={onStart}>
        {busy ? "Starting…" : "Start shift"}
      </Button>
      {!yard.inside && <p className="text-center text-sm text-muted-foreground">Start shift works once you're in the yard.</p>}
    </div>
  );
}
