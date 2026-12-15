// What the driver has captured at each stop today: kept on the phone, sent when there is signal.
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { captureKey, newCapture, sentMessage, type StopCapture } from "@/lib/driverApp/atStop";
import type { DriverStop } from "@/lib/driverApp/stops";
import { deleteCapture, listCaptures, putCapture } from "@/lib/driverApp/stopStore";
import { logScans, sendCapture, StopRefused } from "@/services/driverStopService";

export function useStopCaptures(driverId: string | undefined, onSent: () => void) {
  const [map, setMap] = useState<Record<string, StopCapture>>({});
  const [ready, setReady] = useState(false);
  const ref = useRef(map);
  const sent = useRef(onSent); sent.current = onSent;
  const busy = useRef(false);
  const warned = useRef(false);

  const set = (next: Record<string, StopCapture>) => { ref.current = next; setMap(next); };
  const save = useCallback((c: StopCapture) => {
    const next = { ...c, updatedAt: new Date().toISOString() };
    set({ ...ref.current, [c.key]: next });
    putCapture(next).catch(() => {
      if (!warned.current) toast.error("This phone couldn't keep the stop saved. Don't close the app until it has sent.");
      warned.current = true;
    });
    return next;
  }, []);
  const remove = useCallback((key: string) => {
    const { [key]: _gone, ...rest } = ref.current;
    set(rest);
    deleteCapture(key).catch(() => {});
  }, []);

  /** Sends every finished stop, oldest first; anything that fails stays on the phone for the next try. */
  const flush = useCallback(async () => {
    if (busy.current || !driverId) return;
    busy.current = true;
    let delivered = false;
    try {
      const queued = Object.values(ref.current).filter((c) => c.state === "queued")
        .sort((a, b) => String(a.capturedAt).localeCompare(String(b.capturedAt)));
      for (const c of queued) {
        try {
          const status = await sendCapture(c);
          remove(c.key);
          delivered = true;
          toast[status === "cancelled" ? "error" : "success"](sentMessage(c.leg, status));
        } catch (e) {
          if (e instanceof StopRefused) {
            // Back to the driver with the reason, so it can be put right at the door.
            save({ ...c, state: "draft", refused: e.message });
            toast.error(`${c.trackingNumber ?? "A stop"} wasn't accepted: ${e.message}`);
          }
        }
      }
      for (const c of Object.values(ref.current).filter((x) => x.state === "draft" && x.scans.some((s) => !s.sent))) {
        if (await logScans(c, c.scans.filter((s) => !s.sent)).catch(() => false)) {
          const now = ref.current[c.key];
          if (now) save({ ...now, scans: now.scans.map((s) => ({ ...s, sent: true })) });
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
    listCaptures(driverId)
      .then((all) => {
        if (!live) return;
        // Half-finished stops from earlier days are of no use: only finished ones wait to be sent.
        const stale = (c: StopCapture) => c.state === "draft" && Date.now() - Date.parse(c.updatedAt) > 36 * 3600_000;
        all.filter(stale).forEach((c) => deleteCapture(c.key).catch(() => {}));
        set(Object.fromEntries(all.filter((c) => !stale(c)).map((c) => [c.key, c])));
        setReady(true);
        void flush();
      })
      .catch(() => { if (live) setReady(true); });
    const go = () => void flush();
    window.addEventListener("online", go);
    const timer = window.setInterval(go, 60_000);
    return () => { live = false; window.removeEventListener("online", go); window.clearInterval(timer); };
  }, [driverId, flush]);

  const get = useCallback((stop: DriverStop) => (driverId ? map[captureKey(driverId, stop)] : undefined), [driverId, map]);
  /** Changes one job's capture, creating it on first use. */
  const update = useCallback((stop: DriverStop, change: (c: StopCapture) => Partial<StopCapture>) => {
    if (!driverId || !stop.orderId) return;
    const key = captureKey(driverId, stop);
    const cur = ref.current[key] ?? newCapture(driverId, stop, { proofId: crypto.randomUUID(), damageId: crypto.randomUUID() }, new Date().toISOString());
    if (cur.state === "queued") return; // finished: nothing more to change
    save({ ...cur, ...change(cur) });
  }, [driverId, save]);
  /** The driver has finished the stop: keep it, then try to send it straight away. */
  const finish = useCallback(async (stop: DriverStop, extra: Partial<StopCapture>) => {
    if (!driverId) return;
    const cur = ref.current[captureKey(driverId, stop)];
    if (!cur) return;
    save({ ...cur, ...extra, state: "queued", refused: null, capturedAt: cur.capturedAt ?? new Date().toISOString() });
    await flush();
    if (ref.current[cur.key]?.state === "queued") toast.message(sentMessage(cur.leg, null));
  }, [driverId, flush, save]);

  const queued = Object.values(map).filter((c) => c.state === "queued").length;
  return { ready, get, update, finish, flush, queued };
}
