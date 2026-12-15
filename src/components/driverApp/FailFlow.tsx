// 13 Reason, 14 Evidence, 15 Confirm: what a driver does when a collection or delivery can't be done.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { format } from "date-fns";
import { Camera, Check, ChevronLeft, MessageCircle, Phone, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Textarea } from "@/components/ui/textarea";
import {
  attemptLine, callsCounted, contactTargets, customerFailText, distanceFromStop, draftProblems, evidenceChips, isFar, neighbourHint,
  photoStamp, reasonNoteNeeded, rulesFor, waitedSeconds, waitLabel, FAR_METRES, MAX_FAIL_PHOTOS,
  type ContactRole, type FailDraft, type FailRule,
} from "@/lib/driverApp/failedVisit";
import { stampPhoto } from "@/lib/driverApp/photoStamp";
import { bikeLine, partyAtStop, placeLine, slotWindow, whatsappUrl } from "@/lib/driverApp/road";
import { telUrl, type DriverStop } from "@/lib/driverApp/stops";
import type { Position } from "@/lib/driverApp/yard";
import { toJpeg } from "@/services/issuePhotoService";
import { DEPOT_RECEIVER } from "@/constants/depot";

export type FailStep = "reason" | "evidence" | "confirm";
const STEPS: Array<[FailStep, string]> = [["reason", "Reason"], ["evidence", "Evidence"], ["confirm", "Confirm"]];

function Thumb({ blob, alt, className }: { blob: Blob; alt: string; className?: string }) {
  const [url, setUrl] = useState<string>();
  useEffect(() => { const u = URL.createObjectURL(blob); setUrl(u); return () => URL.revokeObjectURL(u); }, [blob]);
  return url ? <img src={url} alt={alt} className={className} /> : null;
}

const Section = ({ title, status, done, children }: { title: string; status?: string; done?: boolean; children: ReactNode }) => (
  <section aria-label={title} className="rounded-2xl border bg-card p-4">
    <div className="mb-3 flex items-baseline justify-between gap-3">
      <h3 className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">{title}</h3>
      {status && <span className={`flex shrink-0 items-center gap-1 text-sm font-extrabold ${done ? "text-primary" : "text-driver-warn-foreground"}`}>{done && <Check className="h-4 w-4" aria-hidden />}{status}</span>}
    </div>
    {children}
  </section>
);
const Tile = ({ value, label }: { value: string; label: string }) => (
  <div className="rounded-xl bg-muted px-2 py-3 text-center"><p className="font-mono text-xl font-extrabold">{value}</p><p className="text-sm text-muted-foreground">{label}</p></div>
);
const metres = (d: number) => (d < 1000 ? `${Math.round(d)} m` : `${(d / 1000).toFixed(1)} km`);
const hm = (iso: string | null | undefined) => (iso ? format(new Date(iso), "HH:mm") : "—");

export function FailFlow({ stop, number, total, step, draft, rules, rulesError, onRetryRules, pos, posError, saving, onStep, onChange, onContact, onDeliverInstead, onConfirm, onClose }: {
  stop: DriverStop; number: number; total: number; step: FailStep; draft: FailDraft | undefined;
  rules: FailRule[] | undefined; rulesError: boolean; onRetryRules: () => void;
  pos: Position | null; posError: "denied" | "unavailable" | null; saving: boolean;
  onStep: (s: FailStep) => void; onChange: (change: (d: FailDraft) => Partial<FailDraft>) => void;
  onContact: (channel: "call" | "whatsapp", role: ContactRole) => void;
  /** The neighbour or safe place in the notes: go to the ordinary delivery screens instead. */
  onDeliverInstead: () => void; onConfirm: () => void; onClose: () => void;
}) {
  const pickup = stop.type === "pickup";
  const what = pickup ? "collection" : "delivery";
  const person = partyAtStop(stop)?.name?.trim() || stop.contactName || "the customer";
  const first = person.split(/\s+/)[0];
  const list = rulesFor(rules, stop);
  const rule = list.find((r) => r.reason_code === draft?.reasonCode);
  const shown: FailStep = rule && !(reasonNoteNeeded(rule.reason_code) && !draft?.reasonNote.trim()) ? step : "reason";
  const idx = STEPS.findIndex(([s]) => s === shown);
  const hint = neighbourHint(stop.notes, pickup ? "pickup" : "delivery");

  // The clock for the wait at the door.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(t); }, []);

  // The wait starts when the phone first saw itself at the address; failing that, when these screens were opened.
  useEffect(() => {
    if (draft && !draft.arrivedAt) onChange(() => ({ arrivedAt: new Date().toISOString(), arrivalVia: "report" as const, arrivalPos: pos ? { lat: pos.lat, lng: pos.lng } : null }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft?.key, draft?.arrivedAt]);

  // Until there is a photo the saved position follows the phone; the photo then fixes it.
  useEffect(() => {
    if (!pos || !draft || draft.state !== "draft") return;
    const stale = !draft.position || (draft.photos.length === 0 && Date.now() - Date.parse(draft.position.at) > 10_000);
    if (stale) onChange(() => ({ position: { lat: pos.lat, lng: pos.lng, accuracy: pos.accuracy ?? null, at: new Date().toISOString() } }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pos, draft?.key, draft?.photos.length]);

  const input = useRef<HTMLInputElement>(null);
  const addPhoto = async (file: File) => {
    try {
      const at = new Date();
      const stamped = await stampPhoto(await toJpeg(file), photoStamp({ time: format(at, "HH:mm"), lat: pos?.lat, lng: pos?.lng, accuracy: pos?.accuracy }));
      onChange((d) => ({
        photos: [...d.photos, { id: crypto.randomUUID(), blob: stamped, at: at.toISOString(), lat: pos?.lat ?? null, lng: pos?.lng ?? null, accuracy: pos?.accuracy ?? null }].slice(0, MAX_FAIL_PHOTOS),
        position: pos ? { lat: pos.lat, lng: pos.lng, accuracy: pos.accuracy ?? null, at: at.toISOString() } : d.position,
      }));
    } catch { toast.error("That photo couldn't be used. Take it again."); }
  };

  const problems = rule ? draftProblems(stop, draft, rule, now) : [];
  const open = new Set(problems.map((p) => p.step));
  const distance = distanceFromStop(draft?.position, stop);
  const waitS = waitedSeconds(draft?.arrivedAt, draft?.capturedAt ? Date.parse(draft.capturedAt) : now);
  const targets = contactTargets(stop, rule);
  const attempts = draft?.attempts ?? [];
  const calls = rule ? callsCounted(rule, pickup ? "pickup" : "delivery", attempts) : 0;
  const photos = draft?.photos ?? [];
  const back = () => (shown === "reason" ? onClose() : onStep(shown === "confirm" ? "evidence" : "reason"));
  const title = shown === "reason" ? "What happened?" : shown === "evidence" ? `Evidence: ${rule?.label.split(" / ")[0].toLowerCase() ?? ""}` : "Confirm failed visit";
  const preview = rule ? customerFailText({ message: rule.customer_message, leg: pickup ? "pickup" : "delivery", firstName: first, at: hm(draft?.arrivedAt ?? new Date(now).toISOString()), waitS }) : null;

  return (
    <div role="dialog" aria-modal="true" aria-label={`Can't complete stop ${number}`} className="fixed inset-0 z-50 flex flex-col bg-background text-foreground">
      <header className="bg-foreground px-4 pb-3 pt-3 text-background">
        <div className="flex items-center gap-3">
          <button type="button" onClick={back} aria-label="Back" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-background/15"><ChevronLeft className="h-6 w-6" aria-hidden /></button>
          <p className="min-w-0 flex-1 truncate font-mono text-sm">Stop {number} of {total} · {stop.trackingNumber}</p>
          <span className="shrink-0 rounded-full bg-card px-3 py-1 text-sm font-extrabold text-destructive">Can't complete</span>
        </div>
        <h2 className="mt-3 text-3xl font-extrabold leading-tight">{title}</h2>
        <p className="text-base opacity-90">
          {[`${pickup ? "Collect from" : "Deliver to"} ${person}`, placeLine(stop), bikeLine(stop), slotWindow(stop.slotStart) ? `slot ${slotWindow(stop.slotStart)}` : null].filter(Boolean).join(" · ")}
        </p>
        <ol className="mt-3 grid grid-cols-3 gap-2" aria-label="Steps">
          {STEPS.map(([s, label], i) => (
            <li key={s} aria-current={i === idx ? "step" : undefined}>
              <span className={`block h-1.5 rounded-full ${i <= idx ? "bg-background" : "bg-background/25"}`} />
              <span className={`mt-1 block text-center text-sm ${i === idx ? "font-extrabold" : "font-semibold opacity-80"}`}>{label}</span>
            </li>
          ))}
        </ol>
      </header>

      <div className="flex-1 space-y-3 overflow-y-auto p-4">
        {draft?.refused && (
          <p role="alert" className="rounded-2xl border-2 border-destructive bg-card p-4 text-base font-semibold text-destructive">Not accepted by the office: {draft.refused}</p>
        )}

        {shown === "reason" && (
          <>
            {hint && (
              <section aria-label="Try this first" className="rounded-2xl border-2 border-primary bg-secondary p-4">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-primary">Try this first</h3>
                <p className="mt-2 text-lg"><span className="font-extrabold">{hint.label}:</span> "{hint.text}"</p>
                <button type="button" onClick={onDeliverInstead} className="mt-3 min-h-14 w-full rounded-xl bg-primary px-3 text-lg font-extrabold text-primary-foreground">
                  Deliver that way instead
                </button>
              </section>
            )}
            <fieldset className="overflow-hidden rounded-2xl border bg-card">
              <legend className="sr-only">Choose one reason</legend>
              <p aria-hidden className="px-4 pb-2 pt-4 text-xs font-extrabold uppercase tracking-wider text-muted-foreground">Choose one reason</p>
              {!rules && !rulesError && <div aria-busy="true" aria-label="Loading the reasons" className="space-y-2 p-4">{[0, 1, 2, 3].map((i) => <div key={i} className="h-12 animate-pulse rounded-xl bg-muted" />)}</div>}
              {rulesError && (
                <div className="p-4" role="alert">
                  <p className="text-base">The list of reasons didn't load. You need signal the first time.</p>
                  <button type="button" onClick={onRetryRules} className="mt-2 h-12 rounded-xl bg-muted px-4 text-base font-extrabold">Try again</button>
                </div>
              )}
              {list.map((r) => {
                const on = r.reason_code === draft?.reasonCode;
                return (
                  <div key={r.reason_code} className={`border-t ${on ? "bg-destructive/10" : ""}`}>
                    <label htmlFor={`fail-${r.reason_code}`} className="flex min-h-14 cursor-pointer items-center gap-3 px-4 py-2 text-lg font-semibold">
                      <input id={`fail-${r.reason_code}`} type="radio" name="fail-reason" className="h-7 w-7 shrink-0 accent-[hsl(var(--destructive))]"
                        checked={on} onChange={() => onChange(() => ({ reasonCode: r.reason_code }))} />
                      {r.label}
                    </label>
                    {on && (
                      <div className="space-y-2 px-4 pb-3 pl-14">
                        <p className="flex flex-wrap gap-1.5" aria-label="Evidence needed">
                          {evidenceChips(r).map((c) => <span key={c} className="rounded-full border border-destructive bg-card px-2.5 py-1 text-sm font-bold text-destructive">{c}</span>)}
                        </p>
                        {reasonNoteNeeded(r.reason_code) && (
                          <Textarea aria-label="What happened?" placeholder="What happened?" rows={2} maxLength={500} className="bg-card text-base"
                            value={draft?.reasonNote ?? ""} onChange={(e) => onChange(() => ({ reasonNote: e.target.value }))} />
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </fieldset>
          </>
        )}

        {shown === "evidence" && rule && (
          <>
            {rule.photo !== "none" && (
              <Section title={`1 · ${rule.photo_label === "bike" ? "Photos of the bike" : "Photo of the door"}${rule.photo === "optional" ? " (optional)" : ""}`}
                status={photos.length ? `Taken ${hm(photos[0].at)}` : rule.photo === "required" ? "To do" : undefined} done={photos.length > 0}>
                <input ref={input} type="file" accept="image/*" capture="environment" className="hidden" aria-hidden tabIndex={-1}
                  onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void addPhoto(f); }} />
                <ul className="grid grid-cols-2 gap-2">
                  {photos.map((p, i) => (
                    <li key={p.id} className="relative">
                      <Thumb blob={p.blob} alt={`Photo ${i + 1}, taken ${hm(p.at)}`} className="aspect-[4/3] w-full rounded-xl object-cover" />
                      <button type="button" aria-label={`Remove photo ${i + 1}`} onClick={() => onChange((d) => ({ photos: d.photos.filter((x) => x.id !== p.id) }))}
                        className="absolute right-1 top-1 flex h-11 w-11 items-center justify-center rounded-lg bg-foreground/80 text-background"><Trash2 className="h-5 w-5" aria-hidden /></button>
                    </li>
                  ))}
                  {photos.length < MAX_FAIL_PHOTOS && (
                    <li>
                      <button type="button" onClick={() => input.current?.click()}
                        className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-foreground/40 text-base font-extrabold">
                        <Camera className="h-7 w-7" aria-hidden />{photos.length ? "Add another" : "Take photo"}
                      </button>
                    </li>
                  )}
                </ul>
                <p className="mt-2 text-base text-muted-foreground">
                  {rule.photo_label === "bike" ? "Show what is different from the booking." : "Show the door and house number."} Camera only. The time and your position are stamped on the photo.
                </p>
              </Section>
            )}

            <Section title="2 · Location (automatic)"
              status={!draft?.position ? (posError === "denied" ? "Location is off" : "Finding you…") : distance == null ? "Position saved" : isFar(distance) ? `${metres(distance)} away` : "At the address"}
              done={!!draft?.position && !isFar(distance)}>
              <div className="grid grid-cols-3 gap-2">
                <Tile value={distance != null ? metres(distance) : "—"} label="from address" />
                <Tile value={draft?.position?.accuracy != null ? `±${Math.round(draft.position.accuracy)} m` : "—"} label="accuracy" />
                <Tile value={hm(draft?.arrivedAt)} label="arrived" />
              </div>
              {!draft?.position && posError === "denied" && <p className="mt-2 text-base font-semibold text-destructive">Location is switched off for this app. Turn it on in your phone's settings, or call the office.</p>}
              {draft?.position && distance == null && <p className="mt-2 text-base text-muted-foreground">This address has no map position, so the distance can't be checked. Your position is still saved.</p>}
              {isFar(distance) ? (
                <div className="mt-3">
                  <label htmlFor="fail-far" className="text-base font-extrabold text-destructive">You're more than {FAR_METRES} m from the address. Why?</label>
                  <Textarea id="fail-far" rows={2} maxLength={300} className="mt-1 bg-card text-base" value={draft?.farReason ?? ""}
                    onChange={(e) => onChange(() => ({ farReason: e.target.value }))} />
                  <p className="mt-1 text-sm text-muted-foreground">The office is told you weren't at the address.</p>
                </div>
              ) : <p className="mt-2 text-base text-muted-foreground">More than {FAR_METRES} m away? You'll be asked to explain, and the office is told.</p>}
            </Section>

            <Section title={`3 · Tried to contact ${first}`} status={rule.min_calls > 0 ? `${Math.min(calls, rule.min_calls)} of ${rule.min_calls} call${rule.min_calls > 1 ? "s" : ""}` : attempts.length ? `${attempts.length} logged` : undefined} done={!open.has("calls")}>
              {attempts.length === 0 && <p className="text-base text-muted-foreground">No calls or messages from the app yet.</p>}
              <ul className="space-y-2">
                {attempts.map((a) => (
                  <li key={a.id} className="flex items-center gap-2 rounded-xl bg-muted p-3 text-base">
                    <Check className="h-5 w-5 shrink-0 text-primary" aria-hidden />
                    <span className="min-w-0 flex-1">{attemptLine(a, hm(a.started_at))}</span>
                    {a.channel === "call" && (
                      <button type="button" className="min-h-11 shrink-0 px-1 text-sm font-bold underline"
                        onClick={() => onChange((d) => ({ attempts: d.attempts.map((x) => (x.id === a.id ? { ...x, result: x.result === "answered" ? "no_answer" : "answered", sent: false } : x)) }))}>
                        {a.result === "answered" ? "Mark no answer" : "Mark answered"}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
              <div className="mt-3 space-y-2">
                {targets.map((t, i) => (
                  <div key={t.role} className="grid grid-cols-[1fr_auto] gap-2">
                    <a href={telUrl(t.phone)} onClick={() => onContact("call", t.role)}
                      className={`flex min-h-14 items-center justify-center gap-2 rounded-xl px-3 text-lg font-extrabold ${i === 0 ? "bg-primary text-primary-foreground" : "bg-muted"}`}>
                      <Phone className="h-5 w-5 shrink-0" aria-hidden />Call {t.role === "payment_contact" ? "payment contact" : `${t.label.toLowerCase()} ${attempts.some((a) => a.channel === "call" && a.to_role === t.role) ? "again" : ""}`}
                    </a>
                    <a href={whatsappUrl(t.phone)} target="_blank" rel="noreferrer" onClick={() => onContact("whatsapp", t.role)} aria-label={`WhatsApp ${t.name}`}
                      className="flex h-14 w-14 items-center justify-center rounded-xl bg-secondary text-primary"><MessageCircle className="h-6 w-6" aria-hidden /></a>
                  </div>
                ))}
                {targets.length === 0 && <p className="text-base font-semibold text-driver-warn-foreground">There's no phone number on this booking, so calls aren't asked for.</p>}
              </div>
              <p className="mt-2 text-base text-muted-foreground">Calls and messages started here are logged on their own. Change a call to "answered" if they picked up.</p>
            </Section>

            <Section title="4 · Waited at the door" status={rule.min_wait_s > 0 ? (open.has("wait") ? `${Math.round(rule.min_wait_s / 60)} min needed` : `${Math.round(rule.min_wait_s / 60)} min done`) : undefined} done={!open.has("wait")}>
              <div className="flex items-center gap-4">
                <p className="font-mono text-4xl font-extrabold tabular-nums" role="timer" aria-label="Time waited">{String(Math.floor(waitS / 60)).padStart(2, "0")}:{String(waitS % 60).padStart(2, "0")}</p>
                <div className="min-w-0 flex-1">
                  {rule.min_wait_s > 0 && (
                    <div className="h-2.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="Minimum wait" aria-valuemin={0} aria-valuemax={rule.min_wait_s} aria-valuenow={Math.min(waitS, rule.min_wait_s)}>
                      <div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, (waitS / rule.min_wait_s) * 100)}%` }} />
                    </div>
                  )}
                  <p className="mt-1 text-base text-muted-foreground">Started when you arrived ({hm(draft?.arrivedAt)}){rule.min_wait_s > 0 ? ` · minimum ${waitLabel(rule.min_wait_s)}` : ""}</p>
                </div>
              </div>
            </Section>

            <Section title="5 · Anything else (optional)">
              <label htmlFor="fail-card" className="flex min-h-12 cursor-pointer items-center gap-3 text-lg font-semibold">
                <input id="fail-card" type="checkbox" className="h-7 w-7 shrink-0 accent-[hsl(var(--primary))]" checked={!!draft?.cardLeft} onChange={(e) => onChange(() => ({ cardLeft: e.target.checked }))} />
                Calling card left
              </label>
              {!pickup && (
                <label htmlFor="fail-neighbour" className="flex min-h-12 cursor-pointer items-center gap-3 text-lg font-semibold">
                  <input id="fail-neighbour" type="checkbox" className="h-7 w-7 shrink-0 accent-[hsl(var(--primary))]" checked={!!draft?.neighbourTried} onChange={(e) => onChange(() => ({ neighbourTried: e.target.checked }))} />
                  Tried a neighbour · no answer
                </label>
              )}
              <Textarea aria-label="Note for the office" placeholder="Note for the office, e.g. lights off, no car on the drive" rows={3} maxLength={500} className="mt-2 bg-card text-base"
                value={draft?.note ?? ""} onChange={(e) => onChange(() => ({ note: e.target.value }))} />
            </Section>
          </>
        )}

        {shown === "confirm" && rule && (
          <>
            <Section title="Summary">
              <div className="flex gap-3">
                {photos[0] && <Thumb blob={photos[0].blob} alt="Photo of the visit" className="h-24 w-24 shrink-0 rounded-xl object-cover" />}
                <dl className="min-w-0 flex-1 divide-y divide-border text-base">
                  {([
                    ["Reason", rule.label.split(" (")[0]],
                    ["Location", distance != null ? `${metres(distance)}${draft?.position?.accuracy != null ? ` · ±${Math.round(draft.position.accuracy)} m` : ""}` : draft?.position ? "Position saved" : "Not recorded"],
                    ["Contact", [`${attempts.filter((a) => a.channel === "call").length} call${attempts.filter((a) => a.channel === "call").length === 1 ? "" : "s"}`, attempts.some((a) => a.channel === "whatsapp") ? `${attempts.filter((a) => a.channel === "whatsapp").length} WhatsApp` : null].filter(Boolean).join(" · ")],
                    ["Waited", waitLabel(waitS)],
                  ] as Array<[string, string]>).map(([k, v]) => (
                    <div key={k} className="flex justify-between gap-3 py-1.5"><dt className="text-muted-foreground">{k}</dt><dd className="text-right font-extrabold">{v}</dd></div>
                  ))}
                </dl>
              </div>
              {(draft?.cardLeft || draft?.neighbourTried || draft?.note.trim() || draft?.reasonNote.trim() || (isFar(distance) && draft?.farReason.trim())) && (
                <p className="mt-3 rounded-xl bg-muted p-3 text-base">
                  {[draft?.reasonNote.trim() ? `"${draft.reasonNote.trim()}"` : null, draft?.cardLeft ? "Card left" : null, draft?.neighbourTried ? "neighbour tried" : null,
                    isFar(distance) && draft?.farReason.trim() ? `away from the address: ${draft.farReason.trim()}` : null, draft?.note.trim() ? `"${draft.note.trim()}"` : null].filter(Boolean).join(" · ")}
                </p>
              )}
            </Section>

            <Section title="What happens next">
              <ol className="space-y-3 text-lg">
                {[
                  rule.customer_message === "none"
                    ? <><strong>The office contacts {first}.</strong> No message is sent from the app for this reason.</>
                    : <><strong>{first} is told straight away</strong> by text and email, with a link to pick new dates{rule.customer_message === "missed" && photos.length ? " and the photo of your visit" : ""}.</>,
                  <><strong>The slot is cleared</strong> and the job goes back to the planner as needing new dates, the same as a failed Shipday job today.</>,
                  ...(pickup ? [] : [<><strong>The bike stays on your van{stop.slots?.length ? ` in ${stop.slots.join(" + ")}` : ""}.</strong> Take it back to the depot tonight.</>]),
                  <><strong>The office is emailed now</strong> with the reason, your position and your calls. The photos are on the booking.</>,
                ].map((line, i) => (
                  <li key={i} className="flex gap-3">
                    <span aria-hidden className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-foreground font-mono text-base font-extrabold text-background">{i + 1}</span>
                    <span>{line}</span>
                  </li>
                ))}
              </ol>
            </Section>

            {preview && (
              <Section title={`Message ${first} will get`}>
                <p className="rounded-xl bg-secondary p-3 text-lg">{preview} [link]</p>
                <p className="mt-2 text-base text-muted-foreground">Sent by text and email. Test accounts are never messaged.</p>
              </Section>
            )}
          </>
        )}
      </div>

      <footer className="space-y-2 border-t bg-card p-4">
        {shown === "reason" && (
          <>
            <button type="button" disabled={!rule || (reasonNoteNeeded(rule.reason_code) && !draft?.reasonNote.trim())} onClick={() => onStep("evidence")}
              className="h-14 w-full rounded-xl bg-destructive text-lg font-extrabold text-destructive-foreground disabled:bg-muted disabled:text-muted-foreground">Continue · add evidence</button>
            <a href={telUrl(DEPOT_RECEIVER.phone)} onClick={() => onContact("call", "office")} className="flex h-14 items-center justify-center gap-2 rounded-xl bg-muted text-lg font-extrabold">
              <Phone className="h-5 w-5" aria-hidden />Call the office first
            </a>
          </>
        )}
        {shown === "evidence" && (
          <>
            <button type="button" disabled={problems.length > 0} onClick={() => onStep("confirm")}
              className="h-14 w-full rounded-xl bg-destructive text-lg font-extrabold text-destructive-foreground disabled:bg-muted disabled:text-muted-foreground">Continue · check and confirm</button>
            <p className="text-center text-base text-muted-foreground" role="status">{problems[0]?.message ?? "Everything this reason needs is done."}</p>
          </>
        )}
        {shown === "confirm" && (
          <>
            <button type="button" disabled={saving || problems.length > 0} onClick={onConfirm}
              className="h-14 w-full rounded-xl bg-destructive text-lg font-extrabold text-destructive-foreground disabled:bg-muted disabled:text-muted-foreground">
              {saving ? "Saving…" : "Confirm failed visit · next stop"}
            </button>
            {problems[0] && <p className="text-center text-base font-semibold text-destructive" role="status">{problems[0].message}</p>}
            <button type="button" onClick={onClose} className="h-14 w-full rounded-xl bg-muted text-lg font-extrabold">Go back and try again</button>
          </>
        )}
      </footer>
    </div>
  );
}
