// Visits a driver couldn't do today, and the calls made from the app: kept on the phone, sent when there is signal.
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { failKey, failSentMessage, newFailDraft, type ArrivalVia, type ContactRole, type FailAttempt, type FailDraft } from "@/lib/driverApp/failedVisit";
import type { DriverStop } from "@/lib/driverApp/stops";
import { deleteFailDraft, listFailDrafts, putFailDraft } from "@/lib/driverApp/stopStore";
import { logContacts, sendArrival, sendFailedVisit, sendOutOfOrder } from "@/services/failedVisitService";
import { StopRefused } from "@/services/driverStopService";

/** Calls that belong to no open visit record (the office with no job open, or a stop already finished), waiting to be sent. */
interface LooseCall { orderId: string | null; leg: FailDraft["leg"] | null; attempt: FailAttempt }
const looseKey = (driverId: string) => `ccc-driver-calls:${driverId}`;
function readLoose(driverId: string): LooseCall[] {
  try { const v = JSON.parse(localStorage.getItem(looseKey(driverId)) ?? "[]"); return Array.isArray(v) ? v : []; } catch { return []; }
}
function writeLoose(driverId: string, list: LooseCall[]) {
  try { if (list.length) localStorage.setItem(looseKey(driverId), JSON.stringify(list.slice(-50))); else localStorage.removeItem(looseKey(driverId)); } catch { /* storage full or off */ }
}

export function useFailedVisits(driverId: string | undefined, onSent: () => void) {
  const [map, setMap] = useState<Record<string, FailDraft>>({});
  const ref = useRef(map);
  const sent = useRef(onSent); sent.current = onSent;
  const busy = useRef(false);
  const warned = useRef(false);
  /** The call the driver has just left the app to make, so its length can be noted when they come back. */
  const calling = useRef<{ key: string; id: string; startedMs: number; left: boolean } | null>(null);

  const set = (next: Record<string, FailDraft>) => { ref.current = next; setMap(next); };
  const save = useCallback((d: FailDraft) => {
    const next = { ...d, updatedAt: new Date().toISOString() };
    set({ ...ref.current, [d.key]: next });
    putFailDraft(next).catch(() => {
      if (!warned.current) toast.error("This phone couldn't keep the visit saved. Don't close the app until it has sent.");
      warned.current = true;
    });
    return next;
  }, []);
  const remove = useCallback((key: string) => {
    const { [key]: _gone, ...rest } = ref.current;
    set(rest);
    deleteFailDraft(key).catch(() => {});
  }, []);

  /** Sends every confirmed failed visit, oldest first, then any calls not yet logged; what fails stays on the phone. */
  const flush = useCallback(async () => {
    if (busy.current || !driverId) return;
    busy.current = true;
    let delivered = false;
    try {
      const queued = Object.values(ref.current).filter((d) => d.state === "queued")
        .sort((a, b) => String(a.capturedAt).localeCompare(String(b.capturedAt)));
      for (const d of queued) {
        try {
          const status = await sendFailedVisit(d);
          // Kept as "sent", without its photos, so the stop stays failed on this phone until the route is read again.
          if (status === "failed" || status === "already") save({ ...d, state: "sent", photos: [] }); else remove(d.key);
          delivered = true;
          toast[status === "failed" || status === "already" ? "success" : "error"](failSentMessage(status));
        } catch (e) {
          if (e instanceof StopRefused) {
            save({ ...d, state: "draft", capturedAt: null, refused: e.message });
            toast.error(`${d.trackingNumber ?? "A failed visit"} wasn't accepted: ${e.message}`);
          }
        }
      }
      // Arrival times and out-of-order choices go on their own, whatever happens to the stop afterwards.
      for (const d of Object.values(ref.current).filter((x) => (x.arrivedAt && !x.arrivalSent) || (x.outOfOrder && !x.outOfOrder.sent))) {
        const arrived = d.arrivedAt && !d.arrivalSent ? await sendArrival(d).catch(() => "retry" as const) : null;
        const order = d.outOfOrder && !d.outOfOrder.sent ? await sendOutOfOrder(d, d.outOfOrder).catch(() => "retry" as const) : null;
        const now = ref.current[d.key];
        if (now && (arrived === "sent" || order === "sent")) {
          save({ ...now, arrivalSent: now.arrivalSent || arrived === "sent", outOfOrder: now.outOfOrder && order === "sent" ? { ...now.outOfOrder, sent: true } : now.outOfOrder });
        }
      }
      // Calls with no open visit record: sent one job at a time, kept until the office has them.
      let loose = readLoose(driverId);
      for (const group of new Set(loose.map((c) => `${c.orderId ?? ""}:${c.leg ?? ""}`))) {
        const mine = loose.filter((c) => `${c.orderId ?? ""}:${c.leg ?? ""}` === group);
        if (await logContacts({ orderId: mine[0].orderId, leg: mine[0].leg }, mine.map((c) => c.attempt)).catch(() => false)) {
          const ids = new Set(mine.map((c) => c.attempt.id));
          loose = readLoose(driverId).filter((c) => !ids.has(c.attempt.id));
          writeLoose(driverId, loose);
        }
      }
      for (const d of Object.values(ref.current).filter((x) => x.state === "draft" && x.attempts.some((a) => !a.sent))) {
        const unsent = d.attempts.filter((a) => !a.sent);
        if (await logContacts(d, unsent).catch(() => false)) {
          const now = ref.current[d.key];
          const ids = new Set(unsent.map((a) => a.id));
          if (now) save({ ...now, attempts: now.attempts.map((a) => (ids.has(a.id) ? { ...a, sent: true } : a)) });
        }
      }
    } finally {
      busy.current = false;
      if (delivered) sent.current();
    }
  }, [driverId, remove, save]);

  useEffect(() => {
    if (!driverId) return;
    let live = true;
    listFailDrafts(driverId)
      .then((all) => {
        if (!live) return;
        // Half-finished reports from earlier days are of no use: only confirmed ones wait to be sent.
        const stale = (d: FailDraft) => d.state !== "queued" && Date.now() - Date.parse(d.updatedAt) > 36 * 3600_000;
        all.filter(stale).forEach((d) => deleteFailDraft(d.key).catch(() => {}));
        // Anything noted before the phone's storage answered (an arrival, a call) wins over the stored copy.
        set({ ...Object.fromEntries(all.filter((d) => !stale(d)).map((d) => [d.key, d])), ...ref.current });
        void flush();
      })
      .catch(() => {});
    const go = () => void flush();
    // Back from the phone's dialler: note roughly how long the driver was away.
    const seen = () => {
      const c = calling.current;
      if (document.visibilityState === "hidden") { if (c) c.left = true; return; }
      if (!c?.left) return;
      calling.current = null;
      const d = ref.current[c.key];
      if (d && d.state === "draft") {
        const secs = Math.min(7200, Math.max(0, Math.round((Date.now() - c.startedMs) / 1000)));
        save({ ...d, attempts: d.attempts.map((a) => (a.id === c.id ? { ...a, duration_s: secs, sent: false } : a)) });
      }
      go();
    };
    window.addEventListener("online", go);
    document.addEventListener("visibilitychange", seen);
    const timer = window.setInterval(go, 60_000);
    return () => { live = false; window.removeEventListener("online", go); document.removeEventListener("visibilitychange", seen); window.clearInterval(timer); };
  }, [driverId, flush, save]);

  const flushRef = useRef(flush); flushRef.current = flush;
  const get = useCallback((stop: DriverStop) => (driverId ? map[failKey(driverId, stop)] : undefined), [driverId, map]);
  /** Changes one job's record, creating it on first use. */
  const update = useCallback((stop: DriverStop, change: (d: FailDraft) => Partial<FailDraft>) => {
    if (!driverId || !stop.orderId) return;
    const key = failKey(driverId, stop);
    const cur = ref.current[key] ?? newFailDraft(driverId, stop, crypto.randomUUID(), new Date().toISOString());
    if (cur.state !== "draft") return; // confirmed: nothing more to change
    const next = save({ ...cur, ...change(cur) });
    // A new arrival time or out-of-order choice is sent straight away.
    if ((next.arrivedAt && !cur.arrivedAt) || (next.outOfOrder && !cur.outOfOrder)) void flushRef.current();
  }, [driverId, save]);
  /**
   * A call or WhatsApp started from the app is logged on its own. With no stop (the Office tab) only the office can be the target;
   * for a stop that is finished or already reported, the call is kept apart from the visit record.
   */
  const logAttempt = useCallback((stop: DriverStop | null, channel: FailAttempt["channel"], role: ContactRole, opts?: { finished?: boolean }) => {
    if (!driverId) return;
    const attempt: FailAttempt = {
      id: crypto.randomUUID(), channel, to_role: role, started_at: new Date().toISOString(), duration_s: null,
      result: channel === "call" ? "no_answer" : "sent",
    };
    const existing = stop?.orderId ? ref.current[failKey(driverId, stop)] : undefined;
    if (!stop?.orderId || opts?.finished || (existing && existing.state !== "draft")) {
      if (!stop?.orderId && role !== "office") return;
      writeLoose(driverId, [...readLoose(driverId), { orderId: stop?.orderId ?? null, leg: stop?.orderId ? (stop.type === "pickup" ? "pickup" : "delivery") : null, attempt }]);
    } else {
      update(stop, (d) => ({ attempts: [...d.attempts, attempt].slice(-30) }));
      if (channel === "call") calling.current = { key: failKey(driverId, stop), id: attempt.id, startedMs: Date.now(), left: false };
    }
    void flush();
  }, [driverId, flush, update]);
  /** The driver is at the stop: the first time seen counts, however it was seen. */
  const markArrived = useCallback((stop: DriverStop, via: ArrivalVia, pos?: { lat: number; lng: number } | null) => {
    update(stop, (d) => (d.arrivedAt ? {} : { arrivedAt: new Date().toISOString(), arrivalVia: via, arrivalPos: pos ? { lat: pos.lat, lng: pos.lng } : null }));
  }, [update]);
  /** The driver confirmed doing this stop before the one that was next. Asked once per job. */
  const markOutOfOrder = useCallback((stop: DriverStop, o: { stop: number; next: number }) => {
    update(stop, (d) => (d.outOfOrder ? {} : { outOfOrder: { at: new Date().toISOString(), stop: o.stop, next: o.next } }));
  }, [update]);
  /** The driver has confirmed the failed visit: keep it, then try to send it straight away. */
  const finish = useCallback(async (stop: DriverStop) => {
    if (!driverId) return;
    const cur = ref.current[failKey(driverId, stop)];
    if (!cur?.reasonCode || cur.state !== "draft") return;
    save({ ...cur, state: "queued", refused: null, capturedAt: cur.capturedAt ?? new Date().toISOString() });
    await flush();
    if (ref.current[cur.key]?.state === "queued") toast.message(failSentMessage(null));
  }, [driverId, flush, save]);

  const queued = Object.values(map).filter((d) => d.state === "queued").length;
  return { get, update, logAttempt, markArrived, markOutOfOrder, finish, flush, queued };
}
