// What a driver has captured at each stop, kept on the phone (IndexedDB, so photos fit) until the office has it.
// Nothing here is a rule: it only reads and writes StopCapture records, keyed by driver + booking + leg.
import type { StopCapture } from "./atStop";

const DB = "ccc-driver-app", STORE = "stop-captures";
let opening: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === "undefined") { reject(new Error("This phone can't keep stops offline")); return; }
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: "key" }); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Couldn't open the phone's storage"));
  }).catch((e) => { opening = null; throw e; });
  return opening;
}

function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then((db) => new Promise<T>((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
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
