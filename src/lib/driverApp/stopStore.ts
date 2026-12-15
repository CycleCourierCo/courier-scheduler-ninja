// What a driver has captured at each stop, kept on the phone (IndexedDB, so photos fit) until the office has it.
// Nothing here is a rule: it only reads and writes StopCapture records, keyed by driver + booking + leg.
import type { StopCapture } from "./atStop";
import type { FailDraft } from "./failedVisit";

const DB = "ccc-driver-app", STORE = "stop-captures", FAILS = "failed-visits";
let opening: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === "undefined") { reject(new Error("This phone can't keep stops offline")); return; }
    const req = indexedDB.open(DB, 2);
    req.onupgradeneeded = () => {
      for (const name of [STORE, FAILS]) if (!req.result.objectStoreNames.contains(name)) req.result.createObjectStore(name, { keyPath: "key" });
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
