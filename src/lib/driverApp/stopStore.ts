// What a driver has captured at each stop, kept on the phone (IndexedDB, so photos fit) until the office has it.
// Nothing here is a rule: it only reads and writes StopCapture records, keyed by driver + booking + leg.
import type { StopCapture } from "./atStop";
import type { FailDraft } from "./failedVisit";
import { savedDayKey, usableSavedDay, type SavedDay } from "./day";

const DB = "ccc-driver-app", STORE = "stop-captures", FAILS = "failed-visits", DAYS = "saved-days", YARD = "yard-damage";
let opening: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === "undefined") { reject(new Error("This phone can't keep stops offline")); return; }
    const req = indexedDB.open(DB, 4);
    req.onupgradeneeded = () => {
      for (const name of [STORE, FAILS, DAYS, YARD]) if (!req.result.objectStoreNames.contains(name)) req.result.createObjectStore(name, { keyPath: "key" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Couldn't open the phone's storage"));
  }).catch((e) => { opening = null; throw e; });
  return opening;
}

function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>, store = STORE): Promise<T> {
  return open().then((db) => new Promise<T>((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const req = fn(tx.objectStore(store));
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = () => reject(tx.error ?? new Error("Couldn't save on the phone"));
    tx.onabort = () => reject(tx.error ?? new Error("Couldn't save on the phone"));
  }));
}

/** Only this driver's records: a phone shared between drivers never mixes their stops. */
export const listCaptures = (driverId: string) =>
  run<StopCapture[]>("readonly", (s) => s.getAll()).then((all) => all.filter((c) => c.driverId === driverId));
export const putCapture = (c: StopCapture) => run("readwrite", (s) => s.put(c)).then(() => undefined);
export const deleteCapture = (key: string) => run("readwrite", (s) => s.delete(key)).then(() => undefined);

/** Visits that couldn't be done (and the calls made from the app), kept the same way. */
export const listFailDrafts = (driverId: string) =>
  run<FailDraft[]>("readonly", (s) => s.getAll(), FAILS).then((all) => all.filter((c) => c.driverId === driverId));
export const putFailDraft = (c: FailDraft) => run("readwrite", (s) => s.put(c), FAILS).then(() => undefined);
export const deleteFailDraft = (key: string) => run("readwrite", (s) => s.delete(key), FAILS).then(() => undefined);

/** Today's route and loading list as last seen, for opening the app with no signal. Another driver's or another day's copy is deleted, not returned. */
export async function readSavedDay<T>(driverId: string, date: string, kind: string): Promise<SavedDay<T> | null> {
  const key = savedDayKey(driverId, kind);
  const saved = await run<SavedDay<T> | undefined>("readonly", (s) => s.get(key), DAYS);
  const ok = usableSavedDay(saved, driverId, date);
  if (saved && !ok) await run("readwrite", (s) => s.delete(key), DAYS).catch(() => undefined);
  return ok;
}
export const saveDay = <T,>(driverId: string, date: string, kind: string, data: T) =>
  run("readwrite", (s) => s.put({ key: savedDayKey(driverId, kind), driverId, date, kind, savedAt: new Date().toISOString(), data } satisfies SavedDay<T>), DAYS).then(() => undefined);
export const clearSavedDays = () => run("readwrite", (s) => s.clear(), DAYS).then(() => undefined);

/** A damage report started in the yard (marks, notes and photos), kept until it has been sent. */
export interface YardDamageDraft {
  key: string; driverId: string; itemId: string; via: "scan" | "manual"; updatedAt: string;
  marks: Array<{ x: number; y: number; note: string; closeUp: Blob | null; wholeBike: Blob | null }>;
}
const YARD_DRAFT_MAX_AGE_MS = 36 * 3600_000;
export const yardDamageKey = (driverId: string, itemId: string) => `${driverId}:${itemId}`;
/** This driver's unsent damage reports; ones from earlier days are deleted, not returned. */
export async function listYardDamage(driverId: string): Promise<YardDamageDraft[]> {
  const all = await run<YardDamageDraft[]>("readonly", (s) => s.getAll(), YARD);
  const stale = all.filter((d) => Date.now() - Date.parse(d.updatedAt) > YARD_DRAFT_MAX_AGE_MS);
  for (const d of stale) await run("readwrite", (s) => s.delete(d.key), YARD).catch(() => undefined);
  return all.filter((d) => d.driverId === driverId && !stale.includes(d));
}
export const putYardDamage = (d: YardDamageDraft) => run("readwrite", (s) => s.put(d), YARD).then(() => undefined);
export const deleteYardDamage = (key: string) => run("readwrite", (s) => s.delete(key), YARD).then(() => undefined);
export const clearYardDamage = () => run("readwrite", (s) => s.clear(), YARD).then(() => undefined);

const FETCH_LIMIT_MS = 8000;
/** Fetches fresh; with no signal, or when the fetch fails or takes too long, falls back to this driver's saved copy for today, marked with when it was saved. */
export async function withSavedDay<T extends object>(driverId: string, date: string, kind: string, fetcher: () => Promise<T>): Promise<T & { savedAt?: string }> {
  const fallback = async () => {
    const saved = await readSavedDay<T>(driverId, date, kind).catch(() => null);
    return saved ? { ...saved.data, savedAt: saved.savedAt } : null;
  };
  // The phone already knows it has no signal: don't make the driver wait for a request that cannot arrive.
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    const saved = await fallback();
    if (saved) return saved;
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const data = await Promise.race([
      fetcher(),
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("That took too long. Check your signal.")), FETCH_LIMIT_MS); }),
    ]);
    void saveDay(driverId, date, kind, data).catch(() => undefined);
    return data;
  } catch (e) {
    const saved = await fallback();
    if (saved) return saved;
    throw e;
  } finally {
    clearTimeout(timer);
  }
}
