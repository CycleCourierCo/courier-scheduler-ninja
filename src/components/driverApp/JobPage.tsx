// 06 Job, 08 eBay collection and 09 Part-ex swap: everything about one collection or delivery, and the checks before it starts.
import { format } from "date-fns";
import { ArrowDownUp, Check, ChevronLeft, Lock, MessageCircle, Navigation, Phone, PoundSterling } from "lucide-react";
import type { DriverStop, StopParty } from "@/lib/driverApp/stops";
import type { StopCapture } from "@/lib/driverApp/atStop";
import { navigateUrl, telUrl } from "@/lib/driverApp/stops";
import { bikeLine, noteBlocks, slotWindow, stopFailed, stopTags, wazeUrl, whatsappUrl } from "@/lib/driverApp/road";
import type { ContactRole } from "@/lib/driverApp/failedVisit";
import { Chip } from "./parts";

function Party({ label, party, sub, onContact }: { label: string; party?: StopParty; sub?: string; onContact?: (channel: "call" | "whatsapp") => void }) {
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
          <a href={telUrl(party.phone)} onClick={() => onContact?.("call")} aria-label={`Call ${name}`} className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground"><Phone className="h-6 w-6" aria-hidden /></a>
          <a href={whatsappUrl(party.phone)} target="_blank" rel="noreferrer" onClick={() => onContact?.("whatsapp")} aria-label={`WhatsApp ${name}`} className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-secondary text-primary"><MessageCircle className="h-6 w-6" aria-hidden /></a>
        </>
      )}
    </div>
  );
}

const where = (p?: StopParty) => [p?.town, p?.postcode?.split(/\s+/)[0]].filter(Boolean).join(" ");

const money = (v?: number | null) => (v != null && Number(v) > 0 ? `£${Number(v).toLocaleString("en-GB", { maximumFractionDigits: 2 })}` : null);

export function JobPage({ stop, number, total, done, capture, startBlocked, partner, partnerDone, failRefused, onBack, onNavigate, onPaid, onCodeGiven, onStart, onOpenJob, onContact, onFail }: {
  stop: DriverStop; number: number; total: number; done: boolean; capture?: StopCapture;
  /** Why the collection or delivery can't start yet, or null when it can. */
  startBlocked: string | null;
  /** The other booking of a part-exchange at this stop, and whether it is finished. */
  partner?: DriverStop; partnerDone?: boolean;
  /** Why the office sent a failed-visit report back, if it did. */
  failRefused?: string | null;
  onBack: () => void; onNavigate: () => void; onPaid: () => void; onCodeGiven: (given: boolean) => void; onStart: () => void; onOpenJob: (s: DriverStop) => void;
  /** A call or WhatsApp started from this page is logged on its own. */
  onContact: (channel: "call" | "whatsapp", role: ContactRole) => void;
  /** Opens the failed-visit screens. */
  onFail: () => void;
}) {
  const failed = stopFailed(stop);
  const pickup = stop.type === "pickup";
  const slot = slotWindow(stop.slotStart);
  const notes = noteBlocks(stop);
  const sale = stop.needsPayment || stop.ebay;
  const queued = capture?.state === "queued";
  const started = !!capture && (capture.photos.length > 0 || capture.scans.length > 0 || !!capture.signature);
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
          <span className="rounded-full bg-card px-3 py-1 text-sm font-extrabold text-foreground">{failed ? "Failed visit" : done ? (stop.cancelled ? "Cancelled" : "Done") : pickup ? "Collect" : "Deliver"}</span>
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

        {stop.needsPayment && !done && (capture?.paidConfirmedAt ? (
          <p className="flex items-center gap-3 rounded-2xl border-2 border-primary bg-secondary p-4" role="status">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground"><Check className="h-6 w-6" aria-hidden /></span>
            <span><span className="block text-xl font-extrabold">Seller confirmed paid in full</span>
              <span className="block text-base text-muted-foreground">Marked by you at {format(new Date(capture.paidConfirmedAt), "HH:mm")}</span></span>
          </p>
        ) : (
          <section className="rounded-2xl border-2 border-driver-warn-foreground bg-driver-warn p-4 text-driver-warn-foreground" aria-label="Payment check">
            <div className="flex gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-driver-warn-foreground text-driver-warn"><PoundSterling className="h-6 w-6" aria-hidden /></span>
              <div>
                <h3 className="text-xl font-extrabold leading-tight">Check the bike has been paid for</h3>
                <p className="text-base">The buyer pays the seller directly. We never take money. {pickup ? "Don't collect" : "Don't hand the bike over"} until the seller confirms they've been paid.</p>
              </div>
            </div>
            <button type="button" onClick={onPaid} className="mt-3 flex h-14 w-full items-center justify-center gap-2 rounded-xl bg-driver-warn-foreground text-lg font-extrabold text-driver-warn">
              <Phone className="h-5 w-5" aria-hidden />Confirm with seller
            </button>
          </section>
        ))}

        {pickup && stop.collectionCode && !done && (
          <section className="rounded-2xl border-2 border-driver-warn-foreground bg-driver-warn p-4 text-center text-driver-warn-foreground" aria-label="eBay collection code">
            <span className="inline-block rounded-full bg-driver-warn-foreground px-3 py-1 text-sm font-extrabold text-driver-warn">eBay order</span>
            <h3 className="mt-2 text-2xl font-extrabold">Give this code to the seller</h3>
            <p className="mt-3 flex flex-wrap justify-center gap-1.5" aria-label={`Collection code ${stop.collectionCode.split("").join(" ")}`}>
              {stop.collectionCode.trim().split("").map((ch, i) => (
                <span key={i} aria-hidden className="flex h-16 w-12 items-center justify-center rounded-xl border-2 border-foreground bg-card font-mono text-4xl font-extrabold text-foreground">{ch}</span>
              ))}
            </p>
            <p className="mt-3 text-base">Read it out or show the screen before you take the bike. The seller enters it on eBay to confirm the buyer's courier has collected.</p>
            <label htmlFor="ebay-code-given" className="mt-3 flex min-h-14 cursor-pointer items-center gap-3 rounded-xl bg-card px-4 text-left text-lg font-extrabold text-foreground">
              <input id="ebay-code-given" type="checkbox" className="h-7 w-7 shrink-0 accent-[hsl(var(--primary))]" disabled={capture?.state === "queued"}
                checked={!!capture?.codeGivenAt} onChange={(e) => onCodeGiven(e.target.checked)} />
              I've given the code to {stop.sender?.name?.trim().split(/\s+/)[0] || "the seller"}
            </label>
          </section>
        )}
        {pickup && stop.ebay && !stop.collectionCode && !done && (
          <p className="rounded-2xl border-2 border-driver-warn-foreground bg-driver-warn p-4 text-base font-semibold text-driver-warn-foreground">
            eBay order with no collection code on the booking. Call the office if the seller asks for one.
          </p>
        )}

        {partner && (
          <section aria-label="Part-exchange at this stop" className="space-y-2 rounded-2xl border-2 border-primary bg-card p-4">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-primary">Part-exchange · 2 linked bookings, one address</h3>
            {[pickup ? partner : stop, pickup ? stop : partner].map((job, i) => {
              const finished = job === stop ? done : !!partnerDone;
              const value = i === 1 ? money(job.bikeValue) : null;
              return (
                <div key={job.orderId}>
                  {i === 1 && <ArrowDownUp className="mx-auto my-1 h-5 w-5 text-muted-foreground" aria-hidden />}
                  <button type="button" disabled={job === stop} onClick={() => onOpenJob(job)}
                    className={`block w-full rounded-xl p-3 text-left ${job === stop ? "bg-secondary" : "bg-muted"}`}>
                    <span className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">{i + 1} · {i === 0 ? "Deliver" : "Collect part-ex"}</span>
                      <span className="rounded-full bg-card px-2.5 py-1 text-xs font-extrabold">{finished ? "Done" : "To do"}</span>
                    </span>
                    <span className="block text-xl font-extrabold leading-tight">{bikeLine(job)}</span>
                    <span className="block font-mono text-sm">{job.trackingNumber}{job !== stop ? " · tap to open" : ""}</span>
                  </button>
                  {i === 1 && (
                    <p className="mt-2 rounded-xl bg-driver-warn p-3 text-base text-driver-warn-foreground">
                      <strong>{value ? `Valued at ${value}, subject to condition.` : "The value is subject to condition."}</strong> Photograph every mark. The office checks your photos before the value is final.
                    </p>
                  )}
                </div>
              );
            })}
          </section>
        )}

        <section className="divide-y divide-border rounded-2xl border bg-card px-4" aria-label="Contacts">
          <Party label={`${sale ? "Seller" : "Sender"} · ${pickup ? "collecting from" : "sent by"}`} party={stop.sender} sub={pickup ? undefined : where(stop.sender)}
            onContact={done ? undefined : (c) => onContact(c, "sender")} />
          <Party label={`${sale ? "Buyer" : "Receiver"} · ${pickup ? "delivering to" : "delivering here"}`} party={stop.receiver} sub={pickup ? where(stop.receiver) : undefined}
            onContact={done ? undefined : (c) => onContact(c, "receiver")} />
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
            className="flex h-14 items-center justify-center gap-2 rounded-xl bg-secondary text-lg font-extrabold text-primary">
            <Navigation className="h-5 w-5" aria-hidden />Navigate
          </a>
          <button type="button" disabled={done || queued || !!startBlocked} onClick={onStart}
            className="flex h-14 items-center justify-center gap-2 rounded-xl bg-primary px-2 text-lg font-extrabold text-primary-foreground disabled:bg-muted disabled:text-muted-foreground">
            {done ? <Check className="h-5 w-5" aria-hidden /> : (queued || startBlocked) && <Lock className="h-5 w-5" aria-hidden />}
            {failed ? "Failed visit reported" : done ? (stop.cancelled ? "Cancelled" : pickup ? "Collected" : "Delivered")
              : queued ? "Saved on your phone"
              : `${started ? "Continue" : "Start"} ${partner && pickup ? "part-ex collection" : pickup ? "collection" : "delivery"}`}
          </button>
        </div>
        {!done && queued && <p className="text-sm text-muted-foreground">This stop is finished. It will reach the office as soon as you have signal.</p>}
        {!done && !queued && startBlocked && <p className="text-sm font-semibold text-driver-warn-foreground">{startBlocked}</p>}
        {!done && !queued && capture?.refused && <p className="text-sm font-semibold text-destructive">Not accepted: {capture.refused}</p>}
        {failed && <p className="text-base text-muted-foreground">{pickup ? "The office and the planner have this collection back." : "Keep the bike on the van and take it back to the depot tonight."}</p>}
        {!done && !queued && (
          <button type="button" onClick={onFail} className="flex min-h-12 w-full items-center justify-center rounded-xl border-2 border-destructive px-3 text-base font-extrabold text-destructive">
            {pickup ? "Can't collect? Report a problem" : "Can't deliver? Report a problem"}
          </button>
        )}
        {!done && !queued && failRefused && <p className="text-sm font-semibold text-destructive">Failed visit not accepted: {failRefused}</p>}
        <a href={wazeUrl(stop)} target="_blank" rel="noreferrer" onClick={onNavigate} className="flex min-h-11 items-center text-base font-bold underline">Open in Waze</a>
      </footer>
    </div>
  );
}
