// 06 Job: everything about one collection or delivery: who, where, notes, bike, and Navigate.
import { ChevronLeft, Lock, MessageCircle, Navigation, Phone, PoundSterling } from "lucide-react";
import type { DriverStop, StopParty } from "@/lib/driverApp/stops";
import { navigateUrl, telUrl } from "@/lib/driverApp/stops";
import { bikeLine, noteBlocks, slotWindow, stopTags, wazeUrl, whatsappUrl } from "@/lib/driverApp/road";
import { Chip } from "./parts";

function Party({ label, party, sub }: { label: string; party?: StopParty; sub?: string }) {
  const name = party?.name || "Not given";
  return (
    <div className="flex items-center gap-3 py-3">
      <div className="min-w-0 flex-1">
        <p className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">{label}</p>
        <p className="text-xl font-extrabold leading-tight">{name}</p>
        <p className="text-base text-muted-foreground">{[sub, party?.phone].filter(Boolean).join(" · ") || "No phone number"}</p>
      </div>
      {party?.phone && (
        <>
          <a href={telUrl(party.phone)} aria-label={`Call ${name}`} className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground"><Phone className="h-6 w-6" aria-hidden /></a>
          <a href={whatsappUrl(party.phone)} target="_blank" rel="noreferrer" aria-label={`WhatsApp ${name}`} className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-secondary text-primary"><MessageCircle className="h-6 w-6" aria-hidden /></a>
        </>
      )}
    </div>
  );
}

const where = (p?: StopParty) => [p?.town, p?.postcode?.split(/\s+/)[0]].filter(Boolean).join(" ");

export function JobPage({ stop, number, total, done, onBack, onNavigate, onProof }: {
  stop: DriverStop; number: number; total: number; done: boolean; onBack: () => void; onNavigate: () => void; onProof: () => void;
}) {
  const pickup = stop.type === "pickup";
  const slot = slotWindow(stop.slotStart);
  const notes = noteBlocks(stop);
  const sale = stop.needsPayment || stop.ebay;
  const rows: Array<[string, string]> = [
    ["Bike", bikeLine(stop)],
    ...(stop.customerOrderNumber ? [["Customer's order number", stop.customerOrderNumber] as [string, string]] : []),
    ...(stop.customerName ? [["Booked by", stop.customerName] as [string, string]] : []),
    ...(!pickup ? [["Rack space", stop.slots?.length ? stop.slots.join(" + ") : "No rack space"] as [string, string]] : []),
  ];
  return (
    <div role="dialog" aria-modal="true" aria-label={`Stop ${number}: ${stop.contactName ?? "job"}`} className="fixed inset-0 z-50 flex flex-col bg-background text-foreground">
      <header className="bg-primary px-4 pb-4 pt-3 text-primary-foreground">
        <div className="flex items-center gap-3">
          <button type="button" onClick={onBack} aria-label="Back to stops" className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary-foreground/15"><ChevronLeft className="h-6 w-6" aria-hidden /></button>
          <p className="min-w-0 flex-1 truncate font-mono text-sm">Stop {number} of {total} · {stop.trackingNumber}</p>
          <span className="rounded-full bg-card px-3 py-1 text-sm font-extrabold text-foreground">{done ? (stop.cancelled ? "Cancelled" : "Done") : pickup ? "Collect" : "Deliver"}</span>
        </div>
        <h2 className="mt-3 text-3xl font-extrabold leading-tight">{stop.contactName || "Customer"}</h2>
        <p className="text-base opacity-90">{stop.address}</p>
        <dl className="mt-3 grid grid-cols-2 gap-2">
          <div className="rounded-xl bg-primary-foreground/15 px-3 py-2"><dt className="text-xs font-semibold opacity-90">Timeslot</dt><dd className="font-mono text-lg font-extrabold">{slot ?? "Not sent"}</dd></div>
          <div className="rounded-xl bg-primary-foreground/15 px-3 py-2"><dt className="text-xs font-semibold opacity-90">Planned arrival</dt><dd className="font-mono text-lg font-extrabold">{stop.estimatedTime || "—"}</dd></div>
        </dl>
      </header>

      <div className="flex-1 space-y-3 overflow-y-auto p-4">
        <div className="flex flex-wrap gap-1.5">
          {stopTags(stop).filter((t) => t.key !== "type").map((t) => <Chip key={t.key} tone={t.tone}>{t.label}</Chip>)}
          {stop.onTheWayAt && !done && <Chip tone="plain">Customer told you're on the way</Chip>}
        </div>

        {stop.needsPayment && (
          <section className="rounded-2xl border-2 border-driver-warn-foreground bg-driver-warn p-4 text-driver-warn-foreground" aria-label="Payment check">
            <div className="flex gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-driver-warn-foreground text-driver-warn"><PoundSterling className="h-6 w-6" aria-hidden /></span>
              <div>
                <h3 className="text-xl font-extrabold leading-tight">Check the bike has been paid for</h3>
                <p className="text-base">The buyer pays the seller directly. We never take money. Call the payment contact{stop.paymentPhone ? ` (${stop.paymentPhone})` : " on the booking"} before you collect.</p>
              </div>
            </div>
            {stop.paymentPhone && (
              <a href={telUrl(stop.paymentPhone)} className="mt-3 flex h-14 items-center justify-center gap-2 rounded-xl bg-driver-warn-foreground text-lg font-extrabold text-driver-warn">
                <Phone className="h-5 w-5" aria-hidden />Call payment contact
              </a>
            )}
          </section>
        )}
        {stop.ebay && (
          <p className="rounded-2xl border-2 border-driver-warn-foreground bg-driver-warn p-4 text-base font-semibold text-driver-warn-foreground">
            eBay collection: the seller must be given the collection code before you take the bike.
          </p>
        )}

        <section className="divide-y divide-border rounded-2xl border bg-card px-4" aria-label="Contacts">
          <Party label={`${sale ? "Seller" : "Sender"} · ${pickup ? "collecting from" : "sent by"}`} party={stop.sender} sub={pickup ? undefined : where(stop.sender)} />
          <Party label={`${sale ? "Buyer" : "Receiver"} · ${pickup ? "delivering to" : "delivering here"}`} party={stop.receiver} sub={pickup ? where(stop.receiver) : undefined} />
        </section>

        <section className="rounded-2xl border bg-card p-4" aria-label="Notes">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">Notes</h3>
          {notes.length === 0 && <p className="mt-2 text-base text-muted-foreground">No notes on this booking.</p>}
          {notes.map((n, i) => (
            <p key={i} className="mt-2 whitespace-pre-wrap break-words rounded-xl bg-muted p-3 text-base"><span className="font-extrabold">{n.label}:</span> {n.text}</p>
          ))}
        </section>

        <section className="rounded-2xl border bg-card p-4" aria-label="Bike and order">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">Bike &amp; order</h3>
          <dl className="mt-1 divide-y divide-border">
            {rows.map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4 py-2 text-base"><dt className="text-muted-foreground">{k}</dt><dd className="text-right font-bold">{v}</dd></div>
            ))}
          </dl>
        </section>
      </div>

      <footer className="space-y-2 border-t bg-card p-4">
        <div className="grid grid-cols-[1fr_1.4fr] gap-2">
          <a href={navigateUrl(stop)} target="_blank" rel="noreferrer" onClick={onNavigate}
            className="flex h-14 items-center justify-center gap-2 rounded-xl bg-primary text-lg font-extrabold text-primary-foreground">
            <Navigation className="h-5 w-5" aria-hidden />Navigate
          </a>
          <button type="button" disabled className="flex h-14 items-center justify-center gap-2 rounded-xl bg-muted text-lg font-extrabold text-muted-foreground">
            <Lock className="h-5 w-5" aria-hidden />{pickup ? "Start collection" : "Start delivery"}
          </button>
        </div>
        <p className="text-sm text-muted-foreground">Finish this stop in Shipday for now. Finishing it here is the next stage of the new app.</p>
        <div className="flex flex-wrap gap-x-5 gap-y-1 text-base font-bold">
          <a href={wazeUrl(stop)} target="_blank" rel="noreferrer" onClick={onNavigate} className="flex min-h-11 items-center underline">Open in Waze</a>
          <button type="button" onClick={onProof} className="min-h-11 underline">Save a photo proof</button>
        </div>
      </footer>
    </div>
  );
}
