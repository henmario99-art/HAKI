import type { PhotoStore } from "./repository";

/** Browser: package photos in IndexedDB, which allows far more than the
 * ~5 MB of localStorage where the rest of the state lives. */
const DB = "haki-admin";
const STORE = "package-photos";
let opening: Promise<IDBDatabase> | null = null;

function database() {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("No se pudo abrir el almacén de fotos."));
  }).catch((error) => {
    opening = null;
    throw error;
  });
  return opening;
}

async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>) {
  const db = await database();
  return new Promise<T>((resolve, reject) => {
    const transaction = db.transaction(STORE, mode);
    const request = work(transaction.objectStore(STORE));
    // Resolve once the transaction is durable, not only when the request ends.
    transaction.oncomplete = () => resolve(request.result);
    transaction.onerror = transaction.onabort = () =>
      reject(transaction.error ?? new Error("No se pudo guardar la foto."));
  });
}

/** Photos already read, so reopening an order shows it at once. */
const cache = new Map<string, string>();

export const photoStore: PhotoStore = {
  async put(id, dataUri) {
    await run("readwrite", (store) => store.put(dataUri, id));
    cache.set(id, dataUri);
  },
  async read(id) {
    if (cache.has(id)) return cache.get(id)!;
    const value = await run<unknown>("readonly", (store) => store.get(id));
    if (typeof value !== "string") return null;
    cache.set(id, value);
    return value;
  },
  async remove(id) {
    cache.delete(id);
    await run("readwrite", (store) => store.delete(id));
  },
  async ids() {
    const keys = await run("readonly", (store) => store.getAllKeys());
    return keys.filter((key): key is string => typeof key === "string");
  },
};

export const photoDisplayUri = (id: string) => photoStore.read(id);
