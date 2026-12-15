// 12 Customer tracking: arrival window, stops away, live map, the four steps, condition photos, tips and notes.
// Uses the driver app's look. Anything that shows an address, a photo or lets notes be changed waits for the postcode check.
import { lazy, Suspense, useState, type FormEvent, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { Check, Loader2, MessageCircle } from "lucide-react";
import { awayText } from "@/lib/trackingLive";
import { getLiveView, saveStopNotes, verifyLivePostcode, type LiveView } from "@/services/trackingLiveService";

const LiveTrackingMap = lazy(() => import("./LiveTrackingMap"));
const WHATSAPP_URL = "https://wa.me/441217980767";

const Card = ({ title, children, flush }: { title?: string; children: ReactNode; flush?: boolean }) => (
  <section className={`overflow-hidden rounded-2xl border bg-card ${flush ? "" : "p-4"}`}>
    {title && <h3 className={`text-xs font-extrabold uppercase tracking-wide text-muted-foreground ${flush ? "px-4 pt-4" : "mb-3"}`}>{title}</h3>}
    {children}
  </section>
);

function heroLines(v: LiveView): { small: string; big: string; sub: string | null } {
  const { leg } = v;
  const delivery = leg.type === "delivery";
  const slot = leg.slot ? `${leg.slot.start} to ${leg.slot.end}` : null;
  if (v.cancelled) return { small: "This booking", big: "Cancelled", sub: null };
  if (leg.done) return { small: delivery ? "Your bike has been" : "Your bike has been", big: delivery ? "Delivered" : "Collected", sub: null };
  if (leg.today && (leg.started || leg.on_the_way)) {
    const small = delivery ? "Your bike is out for delivery" : "Your driver is out collecting today";
    if (leg.window) {
      const sub = slot ? (leg.window.in_slot === false ? `Today · outside your ${slot} timeslot` : `Today · inside your ${slot} timeslot`) : "Today";
      return { small, big: `${leg.window.from} – ${leg.window.to}`, sub };
    }
    return { small, big: slot ? `${leg.slot!.start} – ${leg.slot!.end}` : "Today", sub: slot ? "Today · your timeslot" : null };
  }
  if (leg.today) return { small: delivery ? "Your bike is due today" : "Your bike is being collected today", big: slot ? `${leg.slot!.start} – ${leg.slot!.end}` : "Today", sub: slot ? "Your timeslot" : null };
  if (leg.date) return { small: delivery ? "Your delivery is booked for" : "Your collection is booked for", big: leg.date, sub: slot ? `Timeslot ${slot}` : "You'll get a 3-hour timeslot before the day" };
  return { small: delivery ? "Your delivery" : "Your collection", big: "Date to be confirmed", sub: "We'll email you as soon as it is booked" };
}

function PostcodeForm({ tracking, why, onKey }: { tracking: string; why: string; onKey: (key: string, postcode: string) => void }) {
  const [postcode, setPostcode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!postcode.trim() || busy) return;
    setBusy(true); setError(null);
    try {
      const r = await verifyLivePostcode(tracking, postcode.trim());
      if (r.key) onKey(r.key, postcode.trim());
      else setError(r.rateLimited ? "Too many tries. Wait a few minutes and try again." : "That postcode doesn't match this booking. Use the collection or delivery postcode.");
    } catch (err) {
      setError((err as Error).message);
    } finally { setBusy(false); }
  };
  return (
    <form onSubmit={submit} className="space-y-2">
      <label htmlFor="live-postcode" className="block text-base font-bold">{why}</label>
      <div className="flex gap-2">
        <input id="live-postcode" value={postcode} onChange={(e) => setPostcode(e.target.value)} autoComplete="postal-code" maxLength={12}
          placeholder="Your postcode" className="h-12 min-w-0 flex-1 rounded-lg border-2 border-input bg-card px-3 text-base font-semibold uppercase" />
        <button type="submit" disabled={busy || !postcode.trim()} className="flex h-12 items-center gap-2 rounded-lg bg-primary px-4 text-base font-bold text-primary-foreground disabled:opacity-60">
          {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}Check
        </button>
      </div>
      {error && <p role="alert" className="text-sm font-semibold text-destructive">{error}</p>}
    </form>
  );
}

function NotesForm({ tracking, liveKey, notes, forDelivery, onSaved }: { tracking: string; liveKey: string; notes: NonNullable<LiveView["notes"]>; forDelivery: boolean; onSaved: () => void }) {
  const [value, setValue] = useState(notes.value);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setMsg(null);
    try {
      await saveStopNotes(tracking, liveKey, value);
      setMsg({ ok: true, text: "Saved. Your driver will see this." });
      onSaved();
    } catch (err) { setMsg({ ok: false, text: (err as Error).message }); } finally { setBusy(false); }
  };
  if (!notes.editable) return <p className="text-base">{notes.value ? `Your notes: ${notes.value}` : "Notes can't be changed now."}</p>;
  return (
    <form onSubmit={save} className="space-y-2">
      <label htmlFor="live-notes" className="block text-base font-bold">{forDelivery ? "Notes for your delivery driver" : "Notes for your collection driver"}</label>
      <textarea id="live-notes" value={value} onChange={(e) => setValue(e.target.value)} maxLength={500} rows={3}
        placeholder="For example: side gate, ring the top bell" className="w-full rounded-lg border-2 border-input bg-card p-3 text-base" />
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm text-muted-foreground">{value.length}/500</span>
        <button type="submit" disabled={busy || value.trim() === notes.value.trim()} className="flex h-12 items-center gap-2 rounded-lg bg-primary px-5 text-base font-bold text-primary-foreground disabled:opacity-60">
          {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}Save notes
        </button>
      </div>
      {msg && <p role={msg.ok ? "status" : "alert"} className={`text-sm font-semibold ${msg.ok ? "text-primary" : "text-destructive"}`}>{msg.text}</p>}
    </form>
  );
}

function Photos({ urls }: { urls: string[] }) {
  const [all, setAll] = useState(false);
  const shown = all ? urls : urls.slice(0, urls.length > 3 ? 2 : 3);
  return (
    <div className="grid grid-cols-3 gap-2">
      {shown.map((u, i) => (
        <a key={u} href={u} target="_blank" rel="noopener noreferrer" className="block aspect-square overflow-hidden rounded-xl bg-secondary">
          <img src={u} alt={`Bike photo ${i + 1}`} loading="lazy" className="h-full w-full object-cover" />
        </a>
      ))}
      {!all && urls.length > 3 && (
        <button type="button" onClick={() => setAll(true)} className="aspect-square rounded-xl bg-secondary text-lg font-extrabold text-primary" aria-label={`Show ${urls.length - 2} more photos`}>
          +{urls.length - 2}
        </button>
      )}
    </div>
  );
}

export default function LiveTracking({ tracking, onPostcodeVerified }: { tracking: string; onPostcodeVerified?: (postcode: string) => void }) {
  const qc = useQueryClient();
  const [liveKey, setLiveKey] = useState<string | null>(null);
  const [notesOpen, setNotesOpen] = useState(false);
  const q = useQuery({
    queryKey: ["trackingLive", tracking, liveKey],
    queryFn: () => getLiveView(tracking, liveKey),
    refetchInterval: (query) => { const l = query.state.data?.leg; return l && l.today && !l.done ? 120_000 : false; },
    placeholderData: (prev) => prev,
    retry: 1,
  });
  const v = q.data;

  if (q.isLoading) return <div className="driver-app rounded-2xl p-3"><div className="h-40 animate-pulse rounded-2xl bg-muted" aria-label="Loading live tracking" /></div>;
  if (q.isError && !v) {
    return (
      <div className="driver-app rounded-2xl p-3">
        <Card>
          <p className="text-base font-bold">Live tracking didn't load.</p>
          <button type="button" onClick={() => q.refetch()} className="mt-3 h-12 rounded-lg border-2 border-primary px-5 text-base font-bold text-primary">Try again</button>
        </Card>
      </div>
    );
  }
  if (!v || !v.found || v.history_only) return null;

  const hero = heroLines(v);
  const { leg } = v;
  const live = leg.today && !leg.done && !v.cancelled;
  const away = live && leg.started ? awayText(leg.driver, leg.stops_away, leg.on_the_way) : null;
  const who = leg.driver || "your driver";
  const delivery = leg.type === "delivery";
  const onKey = (key: string, postcode: string) => { setLiveKey(key); onPostcodeVerified?.(postcode); };
  const showCondition = v.condition ? v.condition.length > 0 : v.photo_count > 0;
  const stageTitle = { collection: "Condition when we collected it", delivery: "Photos at delivery" } as const;

  return (
    <div className="driver-app space-y-3 rounded-2xl p-3" data-testid="live-tracking">
      <section className="rounded-2xl bg-primary p-5 text-primary-foreground">
        <p className="text-base font-semibold opacity-90">{hero.small}</p>
        <p className="mt-1 text-4xl font-extrabold tabular-nums leading-tight">{hero.big}</p>
        {hero.sub && <p className="mt-1 text-base opacity-90">{hero.sub}</p>}
        {away && (
          <p className="mt-4 flex items-center gap-2 rounded-xl bg-primary-foreground/15 px-3 py-2.5 text-base font-bold">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-primary-foreground" aria-hidden />{away}
          </p>
        )}
      </section>

      {live && (
        <Card flush>
          {v.map ? (
            <Suspense fallback={<div className="h-64 animate-pulse bg-muted" />}><LiveTrackingMap map={v.map} /></Suspense>
          ) : null}
          <div className="p-4">
            {v.map ? (
              <p className="text-base">{v.map.position ? `${leg.driver || "Your driver"} is on the way to you. The map updates every couple of minutes.` : "We can't see the van right now. Check back in a few minutes."}</p>
            ) : leg.on_the_way && !v.side ? (
              <PostcodeForm tracking={tracking} onKey={onKey} why={`${leg.driver || "Your driver"} is on the way. Enter your postcode to see the live map.`} />
            ) : leg.on_the_way ? (
              <p className="text-base">The live map is shown to the person at the {delivery ? "delivery" : "collection"} address.</p>
            ) : (
              <p className="text-base">The live map turns on when {who} is on the way to you.</p>
            )}
          </div>
        </Card>
      )}

      {v.steps.length > 0 && (
        <Card title={`${v.bike} · ${v.ref}`}>
          <ol className="space-y-4">
            {v.steps.map((s) => (
              <li key={s.key} className="flex gap-3">
                <span aria-hidden className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${s.state === "done" ? "bg-primary text-primary-foreground" : s.state === "current" ? "border-[3px] border-primary bg-card" : "bg-muted"}`}>
                  {s.state === "done" && <Check className="h-4 w-4" />}
                </span>
                <div className="min-w-0">
                  <p className={`text-base font-extrabold ${s.state === "current" ? "text-primary" : s.state === "todo" ? "text-muted-foreground" : ""}`}>
                    {s.label}<span className="sr-only">{s.state === "done" ? " (done)" : s.state === "current" ? " (now)" : " (to come)"}</span>
                  </p>
                  {(s.at || s.detail) && <p className="text-sm text-muted-foreground">{s.at ? format(new Date(s.at), "EEE d MMM, HH:mm") : s.detail}</p>}
                </div>
              </li>
            ))}
          </ol>
        </Card>
      )}

      {v.missed && (
        <Card title={delivery ? "We missed you" : "We missed your collection"}>
          <p className="text-base">
            Our driver called{v.missed.date ? ` on ${v.missed.date}` : ""} at {v.missed.time}{v.missed.waited_min ? ` and waited ${v.missed.waited_min} minute${v.missed.waited_min === 1 ? "" : "s"}` : ""}.
            {delivery ? " Your bike is safe with us." : ""} Choose new dates and we'll come back.
          </p>
          {v.missed.photos.length > 0 && <div className="mt-3"><Photos urls={v.missed.photos} /></div>}
          {v.missed.photos.length === 0 && v.missed.has_photo && !v.side && (
            <div className="mt-3"><PostcodeForm tracking={tracking} onKey={onKey} why="We took a photo at the door. Enter your postcode to see it." /></div>
          )}
          <a href={v.missed.rebook_path} className="mt-3 flex h-14 items-center justify-center rounded-2xl bg-primary px-3 text-base font-extrabold text-primary-foreground">Choose new dates</a>
        </Card>
      )}

      {showCondition && (
        v.condition ? v.condition.map((c) => (
          <Card key={c.stage} title={stageTitle[c.stage]}>
            {c.photos.length > 0 && <Photos urls={c.photos} />}
            <p className="mt-3 text-base">
              {c.marks.length === 0 ? (c.stage === "collection" ? "No damage was noted at collection." : "No new damage was noted at delivery.")
                : `${c.marks.length} mark${c.marks.length === 1 ? "" : "s"} noted${c.stage === "collection" ? " at collection" : " at delivery"}: ${c.marks.join("; ")}`}
            </p>
          </Card>
        )) : (
          <Card title="Condition when we collected it">
            <PostcodeForm tracking={tracking} onKey={onKey} why={`We took ${v.photo_count} photo${v.photo_count === 1 ? "" : "s"} at collection. Enter your postcode to see them.`} />
          </Card>
        )
      )}

      {!leg.done && !v.cancelled && (
        <Card title={delivery ? `Before ${who} arrives` : `Before ${who} collects`}>
          <ul className="list-disc space-y-2 pl-5 text-base">
            {delivery ? (
              <>
                <li>Someone needs to be in to sign for the bike</li>
                <li>You'll get a text with a live link when the driver sets off for you</li>
                <li>Check the bike before you sign</li>
              </>
            ) : (
              <>
                <li>Someone needs to be in to hand the bike over and sign</li>
                <li>You'll get a text with a live link when the driver sets off for you</li>
                <li>The driver photographs the bike before it goes in the van</li>
              </>
            )}
          </ul>
        </Card>
      )}

      {notesOpen && !leg.done && !v.cancelled && (
        <Card>
          {v.side && v.notes && liveKey
            ? <NotesForm tracking={tracking} liveKey={liveKey} notes={v.notes} forDelivery={v.side === "receiver"} onSaved={() => qc.invalidateQueries({ queryKey: ["trackingLive", tracking] })} />
            : <PostcodeForm tracking={tracking} onKey={onKey} why="Enter your postcode to add notes for the driver." />}
        </Card>
      )}

      <div className="grid grid-cols-2 gap-3">
        {!leg.done && !v.cancelled ? (
          <button type="button" onClick={() => setNotesOpen((o) => !o)} aria-expanded={notesOpen} className="h-14 rounded-2xl border-2 bg-card px-3 text-base font-extrabold">
            {delivery ? "Add delivery notes" : "Add collection notes"}
          </button>
        ) : <span />}
        <a href={WHATSAPP_URL} target="_blank" rel="noopener noreferrer" className="flex h-14 items-center justify-center gap-2 rounded-2xl bg-primary px-3 text-base font-extrabold text-primary-foreground">
          <MessageCircle className="h-5 w-5" aria-hidden />WhatsApp us
        </a>
      </div>
    </div>
  );
}
