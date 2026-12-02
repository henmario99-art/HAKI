import {
  createSeed,
  decodeState,
  decodeStateReport,
  encodeBackup,
  extractInlinePhotos,
  inlinePhotos,
  newPhotoId,
  orderPhotoIds,
  reduceAdmin,
  STORAGE_KEY,
  type Action,
  type AdminState,
} from "./model.ts";
export interface Storage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}
/** Where package photos live, apart from the state: files on the phone,
 * IndexedDB on the web. Photos are JPEG data URIs going in and out. */
export interface PhotoStore {
  put(id: string, dataUri: string): Promise<void>;
  read(id: string): Promise<string | null>;
  remove(id: string): Promise<void>;
  ids(): Promise<string[]>;
}
/** Where the original text is kept when damaged records had to be set aside. */
export const RECOVERY_KEY = `${STORAGE_KEY}/original-danado`;

/** Runs a read-check-write as one step for every copy of the app sharing the
 * storage (on the web: other tabs and windows, with the Web Locks API). */
export type Lock = <T>(work: () => Promise<T>) => Promise<T>;
const noLock: Lock = (work) => work();

export const CONFLICT_MESSAGE =
  "Los datos cambiaron en otra pestaña o ventana. Ya se actualizaron aquí: revisa y vuelve a intentarlo.";

/** Photos younger than this are never swept as unused: another tab, or a
 * draft in this one, may be about to use them. */
const PHOTO_GRACE_MS = 24 * 60 * 60 * 1000;
function photoAge(id: string, now: number) {
  const created = parseInt(id.split("-")[1] ?? "", 36);
  return Number.isFinite(created) ? now - created : Infinity;
}

/** One serialized writer, one snapshot, and publish only AFTER durable storage
 * succeeds. Before every write the stored text is compared with the last one
 * this copy read or wrote: if another tab changed it in between, nothing is
 * overwritten; the fresh data is adopted and the action is refused. */
export class AdminRepository {
  private current: AdminState | null = null;
  /** The stored text as this copy last read or wrote it. */
  private lastRaw: string | null = null;
  private loading: Promise<AdminState> | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private storage: Storage;
  private seed: () => AdminState;
  private photos: PhotoStore | null;
  private lock: Lock;
  private listeners = new Set<(state: AdminState) => void>();
  constructor(
    storage: Storage,
    seed: () => AdminState = createSeed,
    photos: PhotoStore | null = null,
    lock: Lock = noLock,
  ) {
    this.storage = storage;
    this.seed = seed;
    this.photos = photos;
    this.lock = lock;
  }
  /** Called when data written elsewhere (another tab) is adopted. */
  subscribe(listener: (state: AdminState) => void) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
  private async write(state: AdminState) {
    const raw = JSON.stringify(state);
    await this.storage.setItem(STORAGE_KEY, raw);
    this.lastRaw = raw;
  }
  /** What the last load had to set aside or fix (empty when all was sound). */
  repairs: string[] = [];
  /** The saved text exactly as found, untouched: offered for export when the
   * app cannot read it, so nothing is lost while it gets looked at. */
  storedText() {
    return this.storage.getItem(STORAGE_KEY);
  }
  /** The original text kept when damaged records were set aside, if any. */
  recoveryCopy() {
    return this.storage.getItem(RECOVERY_KEY);
  }
  async load(): Promise<AdminState> {
    if (this.current) return this.current;
    if (!this.loading)
      this.loading = this.lock(async () => {
        const raw = await this.storage.getItem(STORAGE_KEY);
        // Only a missing value means "first launch". An empty or unreadable
        // one is refused (and kept), never replaced by the example data.
        let state: AdminState;
        if (raw === null) state = this.seed();
        else {
          let report: ReturnType<typeof decodeStateReport>;
          try {
            report = decodeStateReport(raw);
          } catch (error) {
            throw error instanceof SyntaxError
              ? new Error("Los datos guardados están dañados y no se pueden leer. No se ha modificado nada.")
              : error;
          }
          state = report.state;
          this.repairs = report.repairs;
          // Before anything is written over it, the original text is kept
          // apart (once: an earlier copy is never replaced).
          if (report.repairs.length && (await this.storage.getItem(RECOVERY_KEY)) === null)
            await this.storage.setItem(RECOVERY_KEY, raw);
        }
        this.lastRaw = raw;
        if (raw === null) await this.write(state);
        state = await this.migratePhotos(state);
        this.current = state;
        void this.removeUnusedPhotos(state);
        return state;
      }).catch((error) => {
        this.loading = null;
        throw error;
      });
    return this.loading;
  }
  /** Inside the lock: true when the stored data is still what this copy saw.
   * Otherwise the newer data is adopted (and published) and false returned. */
  private async stillCurrent() {
    const raw = await this.storage.getItem(STORAGE_KEY);
    if (raw === this.lastRaw) return true;
    if (raw === null) throw new Error("Los datos guardados en este navegador se borraron. Recarga la página.");
    const fresh = decodeState(raw);
    this.current = fresh;
    this.lastRaw = raw;
    this.listeners.forEach((notify) => notify(fresh));
    return false;
  }
  /** Adopts data saved by another tab, if any (call on "storage" events or
   * when the window comes back). Never writes. */
  refresh(): Promise<AdminState> {
    const operation = this.queue.then(async () => {
      await this.load();
      await this.lock(() => this.stillCurrent());
      return this.current!;
    });
    this.queue = operation.catch(() => undefined);
    return operation;
  }
  /** Photos saved inside the state by earlier versions move to the photo
   * store: images first, then the lighter state. If anything fails the old
   * state is kept as it is (it still shows its photos) and retried next time. */
  private async migratePhotos(state: AdminState) {
    if (!this.photos || !state.orders.some((o) => o.packagePhoto !== undefined)) return state;
    try {
      const moved = extractInlinePhotos(state);
      for (const [id, photo] of Object.entries(moved.photos)) await this.photos.put(id, photo);
      await this.write(moved.state);
      return moved.state;
    } catch {
      return state;
    }
  }
  /** Best effort: photos no order uses any more (removed, replaced, deleted
   * order, abandoned draft) are deleted from the store. */
  private async removeUnusedPhotos(state: AdminState, only?: Iterable<string>) {
    if (!this.photos) return;
    try {
      const used = orderPhotoIds(state);
      // A full sweep spares recent photos: a draft here or in another tab may
      // still be about to use them. They are swept later if still unused.
      const now = Date.now();
      const candidates = only
        ? [...only]
        : (await this.photos.ids()).filter((id) => photoAge(id, now) > PHOTO_GRACE_MS);
      for (const id of candidates) if (!used.has(id)) await this.photos.remove(id);
    } catch {}
  }
  transact(action: Action): Promise<AdminState> {
    const operation = this.queue.then(async () => {
      await this.load();
      const { previous, next } = await this.lock(async () => {
        if (!(await this.stillCurrent())) throw new Error(CONFLICT_MESSAGE);
        const previous = this.current!;
        const next = reduceAdmin(previous, action);
        if (next !== previous) {
          await this.write(next);
          this.current = next;
        }
        return { previous, next };
      });
      if (next !== previous) void this.removeUnusedPhotos(next, orderPhotoIds(previous));
      return next;
    });
    this.queue = operation.catch(() => undefined);
    return operation;
  }
  /** Keeps one package photo in the store and returns its id, to be used in
   * a draft or a "package-photo" action. */
  async savePhoto(dataUri: string): Promise<string> {
    if (!this.photos) throw new Error("No hay dónde guardar fotos en este dispositivo.");
    const id = newPhotoId();
    await this.photos.put(id, dataUri);
    return id;
  }
  /** The whole backup file, with each order's photo written inside it. */
  async exportBackup(exportedAt: string): Promise<string> {
    const state = await this.load();
    const photos: Record<string, string> = {};
    if (this.photos)
      for (const id of orderPhotoIds(state)) {
        const photo = await this.photos.read(id);
        if (photo) photos[id] = photo;
      }
    return encodeBackup(inlinePhotos(state, photos), exportedAt);
  }
  /** Restores a validated backup state (see decodeBackup): its photos go to
   * the store first, then the state replaces everything. The previous photos
   * are cleaned up once nothing uses them. */
  async restoreBackup(state: AdminState): Promise<AdminState> {
    const moved = this.photos ? extractInlinePhotos(state) : { state, photos: {} };
    for (const [id, photo] of Object.entries(moved.photos)) await this.photos!.put(id, photo);
    const next = await this.transact({ type: "restore-backup", state: moved.state });
    void this.removeUnusedPhotos(next);
    return next;
  }
}
