// 07 Confirm paid: the driver calls the payment contact and marks the answer. We never take money.
import { useState } from "react";
import { format } from "date-fns";
import { Check, MessageCircle, Phone } from "lucide-react";
import type { DriverStop } from "@/lib/driverApp/stops";
import { telUrl } from "@/lib/driverApp/stops";
import { whatsappUrl } from "@/lib/driverApp/road";
import { DEPOT_RECEIVER } from "@/constants/depot";
import type { ContactRole } from "@/lib/driverApp/failedVisit";
import { Sheet } from "./parts";

function Contact({ label, name, phone, note, who = name, onContact }: { label: string; name: string; phone?: string | null; note?: string; who?: string; onContact?: (channel: "call" | "whatsapp") => void }) {
  return (
    <div className="flex items-center gap-3 rounded-xl bg-muted p-3">
      <div className="min-w-0 flex-1">
        <p className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">{label}</p>
        <p className="text-xl font-extrabold leading-tight">{name}</p>
        <p className="text-base text-muted-foreground">{[phone !== name ? phone : null, note].filter(Boolean).join(" · ") || "No phone number on the booking"}</p>
      </div>
      {phone && (
        <>
          <a href={telUrl(phone)} onClick={() => onContact?.("call")} aria-label={`Call ${who}`} className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground"><Phone className="h-6 w-6" aria-hidden /></a>
          <a href={whatsappUrl(phone)} target="_blank" rel="noreferrer" onClick={() => onContact?.("whatsapp")} aria-label={`WhatsApp ${who}`} className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-secondary text-primary"><MessageCircle className="h-6 w-6" aria-hidden /></a>
        </>
      )}
    </div>
  );
}

export function ConfirmPaidSheet({ stop, confirmedAt, onConfirm, onClose, onContact, onFail }: {
  stop: DriverStop; confirmedAt: string | null; onConfirm: () => void; onClose: () => void;
  /** A call or WhatsApp started from this sheet is logged on its own. */
  onContact: (channel: "call" | "whatsapp", role: ContactRole) => void;
  /** Not paid: opens the failed-visit screens. */
  onFail: () => void;
}) {
  const pickup = stop.type === "pickup";
  const [notPaid, setNotPaid] = useState(false);
  const seller = stop.sender?.name || "the seller";
  const other = pickup ? stop.receiver : stop.sender;
  return (
    <Sheet title={pickup ? "Check the seller has been paid" : "Check the bike has been paid for"} onClose={onClose}
      footer={confirmedAt ? (
        <button type="button" onClick={onClose} className="h-14 w-full rounded-xl bg-primary text-lg font-extrabold text-primary-foreground">
          {pickup ? "Paid · continue to collection" : "Paid · continue to delivery"}
        </button>
      ) : (
        <div className="space-y-2">
          <button type="button" onClick={onConfirm} className="h-14 w-full rounded-xl bg-primary text-lg font-extrabold text-primary-foreground">
            Confirmed · paid in full
          </button>
          <div className="grid grid-cols-2 gap-2">
            <a href={telUrl(DEPOT_RECEIVER.phone)} className="flex h-14 items-center justify-center rounded-xl bg-muted text-base font-extrabold">Wait / call office</a>
            <button type="button" onClick={() => setNotPaid(true)} className="h-14 rounded-xl bg-destructive/15 text-base font-extrabold text-destructive">
              Not paid · can't {pickup ? "collect" : "hand over"}
            </button>
          </div>
        </div>
      )}>
      <div className="space-y-4">
        <p className="text-xs font-extrabold uppercase tracking-wider text-driver-warn-foreground">{pickup ? "Paid on collection" : "Paid on delivery"}</p>
        <p className="rounded-2xl bg-driver-warn p-4 text-base text-driver-warn-foreground">
          The buyer pays the seller directly. <strong>We don't take money.</strong>{" "}
          {pickup ? "Don't load the bike until the seller confirms they've been paid in full." : "Don't hand the bike over until the seller confirms they've been paid in full."}
        </p>

        <section aria-label="Call the payment contact" className="space-y-2">
          <h3 className="text-xl font-extrabold">Call the payment contact</h3>
          <Contact label="Payment contact" name={stop.paymentPhone || seller} who="the payment contact" phone={stop.paymentPhone} note={stop.paymentPhone ? "the payment number on the booking" : undefined}
            onContact={(c) => onContact(c, "payment_contact")} />
          {other?.name && <Contact label={pickup ? "Buyer · receiver" : "Seller · sender"} name={other.name} phone={other.phone} onContact={(c) => onContact(c, pickup ? "receiver" : "sender")} />}
        </section>

        {confirmedAt && (
          <p className="flex items-center gap-3 rounded-2xl border-2 border-primary bg-secondary p-4" role="status">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground"><Check className="h-6 w-6" aria-hidden /></span>
            <span><span className="block text-xl font-extrabold">Confirmed paid in full</span>
              <span className="block text-base text-muted-foreground">Marked by you at {format(new Date(confirmedAt), "HH:mm")}. Saved on the booking with your name.</span></span>
          </p>
        )}
        {notPaid && !confirmedAt && (
          <div className="rounded-2xl border-2 border-destructive bg-card p-4" role="alert">
            <p className="text-xl font-extrabold text-destructive">Don't {pickup ? "take" : "hand over"} the bike</p>
            <p className="mt-1 text-base">Report it so the office, the planner and the booking all know. Call the office if you're not sure.</p>
            <button type="button" onClick={onFail} className="mt-3 h-14 w-full rounded-xl bg-destructive text-lg font-extrabold text-destructive-foreground">
              Report a failed {pickup ? "collection" : "delivery"}
            </button>
            <a href={telUrl(DEPOT_RECEIVER.phone)} onClick={() => onContact("call", "office")} className="mt-2 flex h-14 items-center justify-center gap-2 rounded-xl bg-muted text-lg font-extrabold">
              <Phone className="h-5 w-5" aria-hidden />Call the office
            </a>
          </div>
        )}
        {!confirmedAt && <p className="text-base text-muted-foreground">Only mark it once {seller} has given you a clear yes. Your name and the time are saved on the booking.</p>}
      </div>
    </Sheet>
  );
}
