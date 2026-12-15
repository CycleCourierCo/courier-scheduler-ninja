// 04 Stops: the route in running order. Finished stops collapse to one line; the next stop stands out.
import { useState } from "react";
import { Check, Phone } from "lucide-react";
import type { DriverStop, StopGroup } from "@/lib/driverApp/stops";
import { telUrl } from "@/lib/driverApp/stops";
import { bikeLine, doneSummary, groupFinished, placeLine, slotWindow, stopFailed, stopFinished, stopTags } from "@/lib/driverApp/road";
import { Chip } from "./parts";

export interface NumberedGroup extends StopGroup { number: number }

function JobRow({ stop, done, onOpen }: { stop: DriverStop; done: boolean; onOpen: () => void }) {
  const slot = slotWindow(stop.slotStart);
  const name = stop.contactName || (stop.type === "pickup" ? stop.sender?.name : stop.receiver?.name) || "Customer";
  return (
    <button type="button" onClick={onOpen} aria-label={`Open job: ${stop.type === "pickup" ? "collect from" : "deliver to"} ${name}`}
      className="block min-h-12 w-full rounded-lg py-1 text-left">
      <span className="flex flex-wrap items-center gap-1.5">
        {stopTags(stop).map((t) => <Chip key={t.key} tone={t.tone}>{t.label}</Chip>)}
        {done && (stopFailed(stop) ? <Chip tone="bad">Failed visit</Chip> : <Chip tone="ok">{stop.cancelled ? "Cancelled" : "Done"}</Chip>)}
        {!done && stop.onTheWayAt && <Chip tone="plain">On the way</Chip>}
      </span>
      <span className="mt-1 block text-xl font-extrabold leading-tight">{name}</span>
      <span className="block text-base text-muted-foreground">
        {[placeLine(stop), bikeLine(stop), stop.slots?.length ? `space ${stop.slots.join(" + ")}` : null].filter(Boolean).join(" · ")}
      </span>
      <span className="mt-1 block text-base tabular-nums">
        {slot && <span className="font-extrabold">{slot}</span>}
        {slot && stop.estimatedTime && " · "}
        {stop.estimatedTime && <>ETA <span className="font-bold">{stop.estimatedTime}</span></>}
        {!slot && !stop.estimatedTime && <span className="text-muted-foreground">No slot sent</span>}
      </span>
    </button>
  );
}

export function StopList({ groups, nextIndex, proofSaved, onOpen, onCall }: {
  groups: NumberedGroup[]; nextIndex: number; proofSaved: (s: DriverStop) => boolean; onOpen: (s: DriverStop) => void;
  /** The call button on a stop was tapped: logged for the office. */
  onCall?: (s: DriverStop) => void;
}) {
  const [showDone, setShowDone] = useState(false);
  const finished = groups.filter((g) => groupFinished(g, proofSaved));
  const shown = showDone ? groups : groups.filter((g) => !groupFinished(g, proofSaved));

  return (
    <div className="space-y-3">
      {finished.length > 0 && (
        <button type="button" onClick={() => setShowDone((v) => !v)} aria-expanded={showDone}
          className="flex min-h-12 w-full items-center gap-3 rounded-xl px-1 text-left">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-secondary text-primary"><Check className="h-5 w-5" aria-hidden /></span>
          <span className="min-w-0 flex-1 text-base">
            <span className="font-mono font-extrabold">{finished.map((g) => g.number).join(" · ")}</span>{" "}
            <span className="text-muted-foreground">{doneSummary(finished)}</span>
          </span>
          <span className="shrink-0 text-sm font-bold underline">{showDone ? "Hide" : "Show"}</span>
        </button>
      )}

      {groups.length === 0 && <p className="rounded-xl border bg-card p-4 text-base">No stops on this route.</p>}
      {groups.length > 0 && nextIndex === -1 && (
        <p className="rounded-xl border-2 border-primary bg-secondary p-4 text-lg font-extrabold" role="status">All stops done. Head back to the yard.</p>
      )}

      <ol className="space-y-3">
        {shown.map((g) => {
          const isNext = groups[nextIndex]?.number === g.number;
          const done = groupFinished(g, proofSaved);
          const caller = g.stops.find((s) => s.phoneNumber);
          const phone = caller?.phoneNumber;
          return (
            <li key={g.number} className={`rounded-2xl border bg-card p-4 ${isNext ? "border-2 border-primary shadow-md" : ""} ${done ? "opacity-70" : ""}`}>
              {isNext && <p className="mb-2 text-sm font-extrabold uppercase tracking-wider text-primary">Next stop</p>}
              <div className="flex items-start gap-3">
                <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full font-mono text-lg font-extrabold ${isNext ? "bg-primary text-primary-foreground" : "bg-foreground text-background"}`}
                  aria-label={`Stop ${g.number}`}>{g.number}</span>
                <div className="min-w-0 flex-1 divide-y divide-border">
                  {g.stops.map((s, j) => (
                    <div key={`${s.orderId}-${s.type}-${j}`} className={j > 0 ? "pt-2" : g.stops.length > 1 ? "pb-2" : ""}>
                      <JobRow stop={s} done={stopFinished(s, proofSaved)} onOpen={() => onOpen(s)} />
                    </div>
                  ))}
                </div>
                {phone && (
                  <a href={telUrl(phone)} onClick={() => caller && onCall?.(caller)} aria-label={`Call stop ${g.number}`}
                    className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-secondary text-primary">
                    <Phone className="h-6 w-6" aria-hidden />
                  </a>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
