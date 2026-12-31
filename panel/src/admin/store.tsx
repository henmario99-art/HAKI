import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { ActivityIndicator, Pressable, Text, useColorScheme, View } from "react-native";
import { AdminRepository, RECOVERY_KEY, type Lock } from "./repository";
import { photoDisplayUri, photoStore } from "./photo-store";
import { saveBackupFile } from "./backup-file";
import { createSeed, exchangeDraft, localDate, newDraft, reduceAdmin, STORAGE_KEY, type Action, type AdminState, type Draft, type Order } from "./model";
import { HttpApi, SessionError } from "./remote-api";
import { RemoteRepository } from "./remote-repository";
import { CodePrompt, LoginScreen } from "./login";

/** The live HAKI data (Supabase) by default since the switch of 14/11/2026.
 * EXPO_PUBLIC_HAKI_BACKEND=local keeps this device's own data (development only). */
const REMOTE = process.env.EXPO_PUBLIC_HAKI_BACKEND !== "local";

/** The data made while testing in Expo Go/the browser is never migrated:
 * once connected to the live system it is erased from this device. */
async function eraseLocalTestData() {
  await AsyncStorage.multiRemove([STORAGE_KEY, RECOVERY_KEY]).catch(() => {});
  for (const id of await photoStore.ids().catch(() => [] as string[])) await photoStore.remove(id).catch(() => {});
}

/** Web: tabs and windows of the same browser share the data, so every
 * read-check-write runs under one lock for all of them (Web Locks API). */
function browserLock(): Lock | undefined {
  if (process.env.EXPO_OS !== "web") return undefined;
  const locks = globalThis.navigator?.locks;
  if (!locks) return undefined;
  return (work) => locks.request("haki-admin-state", work);
}

type SetDraft = (draft: Draft | ((previous: Draft) => Draft)) => void;
interface Store {
  state: AdminState;
  /** `now`: its result shows at once, and goes if it cannot be saved. */
  mutate: (action: Action, now?: boolean) => Promise<AdminState>;
  /** Keeps a package photo apart from the state; returns its id. */
  savePhoto: (dataUri: string) => Promise<string>;
  /** The backup file (JSON), photos included. */
  exportBackup: () => Promise<string>;
  /** Replaces everything with a backup already checked by decodeBackup. */
  restoreBackup: (state: AdminState) => Promise<AdminState>;
  /** What loading had to set aside or fix this session (usually empty). */
  repairs: string[];
  /** The original saved text kept when damaged records were set aside. */
  recoveryCopy: () => Promise<string | null>;
  /** What an <Image> shows for a package photo (stored id or server ref). */
  photoUri: (ref: string, orderId: string) => Promise<string | null>;
  /** True when connected to the live HAKI data. */
  remote: boolean;
  /** Live data only: one's account, the team and the log. */
  access: HttpApi | null;
  /** Ends the session on the server (already ended: `false`). */
  signOut: (onServer?: boolean) => Promise<void>;
  /** Live data only: uploads a store photo and returns its public address. */
  saveCatalogPhoto: (dataUri: string) => Promise<string>;
  /** Live data only: the public store's settings, and saving changed ones. */
  storeConfig: Record<string, unknown> | null;
  saveStoreConfig: (changes: Record<string, unknown>) => Promise<void>;
  setDraft: SetDraft;
  startOrder: (pickupDate?: string) => void;
  /** Starts a garment exchange for a delivered order (see exchangeDraft). */
  startExchange: (order: Order) => void;
}
const Context = createContext<Store | null>(null);
/** On their own: the order being made changes with every letter and every
 * garment, and the colours almost never do. Only what uses them draws again. */
const DraftContext = createContext<Draft | null>(null);
const SetDraftContext = createContext<SetDraft>(() => {});
const PaletteContext = createContext<Palette | null>(null);

function DraftProvider({ children }: { children: ReactNode }) {
  const [draft, setDraft] = useState<Draft>(newDraft);
  return (
    <SetDraftContext.Provider value={setDraft}>
      <DraftContext.Provider value={draft}>{children}</DraftContext.Provider>
    </SetDraftContext.Provider>
  );
}

/** Never fails: an action that no longer applies is left out. */
function withActions(state: AdminState | null, actions: Action[]) {
  if (!state) return state;
  return actions.reduce((before, action) => {
    try {
      return reduceAdmin(before, action);
    } catch {
      return before;
    }
  }, state);
}
interface ProviderProps {
  children: ReactNode;
  onReady?: (ready: boolean) => void;
}
export function AdminProvider(props: ProviderProps) {
  return (
    <DraftProvider>
      <DataProvider {...props} />
    </DraftProvider>
  );
}
function DataProvider({ children, onReady }: ProviderProps) {
  // Created once: the live data (with its login) or this device's data.
  const [{ api, repository }] = useState(() => {
    if (!REMOTE) return { api: null, repository: new AdminRepository(AsyncStorage, createSeed, photoStore, browserLock()) };
    const http = new HttpApi(AsyncStorage);
    return { api: http, repository: new RemoteRepository(http) as AdminRepository | RemoteRepository };
  });
  const [saved, setState] = useState<AdminState | null>(null);
  // What is shown before it is saved, over what is. Once saved they change
  // nothing; what cannot be saved leaves, and all is as it was.
  const [ahead, setAhead] = useState<Action[]>([]);
  const state = useMemo(() => withActions(saved, ahead), [saved, ahead]);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  // Remote only: no session yet, or it ended.
  const [needsLogin, setNeedsLogin] = useState(false);
  const [exportNote, setExportNote] = useState("");
  // A delicate action waits for a fresh verification code.
  const [codeWait, setCodeWait] = useState<{ resolve: () => void; reject: (error: Error) => void } | null>(null);
  useEffect(() => {
    if (!api) return;
    let waiting: Promise<void> | null = null;
    const askCode = () =>
      (waiting ??= new Promise<void>((resolve, reject) => setCodeWait({ resolve, reject })).finally(() => {
        waiting = null;
        setCodeWait(null);
      }));
    api.listen(askCode, () => setNeedsLogin(true));
  }, [api]);
  const [repairs, setRepairs] = useState<string[]>([]);
  const [storeConfig, setStoreConfig] = useState<Record<string, unknown> | null>(null);
  const setDraft = useContext(SetDraftContext);
  useEffect(() => {
    let live = true;
    (async () => {
      if (REMOTE) {
        const snapshot = await api!.open();
        if (!snapshot) throw new SessionError("");
        if (repository instanceof RemoteRepository) repository.prime(snapshot);
      }
      return repository.load();
    })()
      .then((value) => {
        if (live) {
          setState(value);
          setRepairs(repository.repairs);
          if (repository instanceof RemoteRepository) setStoreConfig(repository.storeConfig);
          setError("");
          setNeedsLogin(false);
          onReady?.(true);
          if (REMOTE) void eraseLocalTestData();
        }
      })
      .catch((e) => {
        if (live) {
          if (e instanceof SessionError) setNeedsLogin(true);
          else setError(String(e.message));
          onReady?.(true);
        }
      });
    return () => {
      live = false;
    };
  }, [attempt, onReady, api, repository]);
  // Data saved by another tab shows here at once; on a conflict too.
  useEffect(
    () =>
      repository.subscribe((next) => {
        setState(next);
        // A reload from the server also brings the latest store settings.
        if (repository instanceof RemoteRepository) setStoreConfig(repository.storeConfig);
      }),
    [repository],
  );
  useEffect(() => {
    if (process.env.EXPO_OS !== "web" || typeof window === "undefined") return;
    const refresh = () => void repository.refresh().catch(() => {});
    const onStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY || event.key === null) refresh();
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    window.addEventListener("storage", onStorage);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("storage", onStorage);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [repository]);
  const mutate = useCallback(async (action: Action, now = false) => {
    if (now) setAhead((all) => [...all, action]);
    try {
      const next = await repository.transact(action);
      setState(next);
      return next;
    } catch (error) {
      if (error instanceof SessionError) setNeedsLogin(true);
      throw error;
    } finally {
      if (now) setAhead((all) => all.filter((one) => one !== action));
    }
  }, [repository]);
  const saveCatalogPhoto = useCallback(async (dataUri: string) => {
    const repo = repository;
    if (!(repo instanceof RemoteRepository)) throw new Error("Las fotos de la tienda solo se suben con los datos reales.");
    return repo.saveCatalogPhoto(dataUri);
  }, [repository]);
  const saveStoreConfig = useCallback(async (changes: Record<string, unknown>) => {
    const repo = repository;
    if (!(repo instanceof RemoteRepository)) throw new Error("La tienda solo se edita con los datos reales.");
    try {
      setStoreConfig(await repo.saveStoreConfig(changes));
    } catch (error) {
      if (error instanceof SessionError) setNeedsLogin(true);
      setStoreConfig(repo.storeConfig);
      throw error;
    }
  }, [repository]);
  const signOut = useCallback(async (onServer = true) => {
    if (!api) return;
    if (onServer) await api.logout();
    if (repository instanceof RemoteRepository) repository.forget();
    // Nothing of the account stays on screen or in memory.
    if (process.env.EXPO_OS === "web") return void globalThis.location.reload();
    setDraft(newDraft());
    setState(null);
    setNeedsLogin(true);
  }, [api, repository, setDraft]);
  const photoUri = useCallback(async (ref: string, orderId: string) => {
    const repo = repository;
    return repo instanceof RemoteRepository ? repo.photoUrl(ref, orderId) : photoDisplayUri(ref);
  }, [repository]);
  const recoveryCopy = useCallback(() => repository.recoveryCopy(), [repository]);
  const savePhoto = useCallback((dataUri: string) => repository.savePhoto(dataUri), [repository]);
  const exportBackup = useCallback(() => repository.exportBackup(new Date().toISOString()), [repository]);
  const restoreBackup = useCallback(async (backup: AdminState) => {
    const next = await repository.restoreBackup(backup);
    setState(next);
    return next;
  }, [repository]);
  const startOrder = useCallback(
    (pickupDate?: string) => setDraft(newDraft(pickupDate)),
    [setDraft],
  );
  const store = useMemo<Store | null>(
    () =>
      state && {
        state,
        mutate,
        savePhoto,
        exportBackup,
        restoreBackup,
        repairs,
        recoveryCopy,
        photoUri,
        remote: REMOTE,
        access: api,
        signOut,
        saveCatalogPhoto,
        storeConfig,
        saveStoreConfig,
        setDraft,
        startOrder,
        startExchange: (order: Order) =>
          setDraft(exchangeDraft(order, undefined, state.orders)),
      },
    [
      state,
      mutate,
      savePhoto,
      exportBackup,
      restoreBackup,
      repairs,
      recoveryCopy,
      photoUri,
      saveCatalogPhoto,
      storeConfig,
      saveStoreConfig,
      setDraft,
      startOrder,
      api,
      signOut,
    ],
  );
  // Mario (18/12): light or dark as the phone or computer is set, never chosen here.
  const system = useColorScheme();
  const palette = paletteOf(state?.design === "Aire", system === "dark");
  if (REMOTE && needsLogin)
    return (
      <LoginScreen
        notice={state ? "Tu sesión terminó. Vuelve a entrar para seguir." : undefined}
        api={api!}
        onDone={() => {
          // Maybe another account: everything is read again.
          if (repository instanceof RemoteRepository) repository.forget();
          setState(null);
          setNeedsLogin(false);
          setAttempt((a) => a + 1);
        }}
      />
    );
  if (!store)
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: "#0A0A0A",
          justifyContent: "center",
          padding: 30,
          gap: 20,
        }}
      >
        <Text style={{ fontSize: 32, fontWeight: "700", color: "#FFFFFF" }}>
          HAKI Admin
        </Text>
        {error ? (
          <>
            <Text style={{ color: "#FFFFFF" }}>{error}</Text>
            <Text style={{ color: "#FFFFFF" }}>
              No se ha sobrescrito el almacenamiento local.
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => setAttempt((a) => a + 1)}
            >
              <Text style={{ color: "#FFFFFF" }}>Reintentar</Text>
            </Pressable>
            {/* The saved text, exactly as it is, so it can be looked at or
                recovered while the app cannot open it. */}
            <Pressable
              accessibilityRole="button"
              onPress={() =>
                void repository.storedText()
                  .then((raw) => {
                    if (raw === null) throw new Error("No hay datos guardados.");
                    return saveBackupFile(raw, `haki-datos-sin-leer-${localDate()}.json`);
                  })
                  .then(
                    () => setExportNote("Copia guardada. Contiene datos de clientes: guárdala en un lugar privado."),
                    (e: Error) => setExportNote(e.message),
                  )
              }
            >
              <Text style={{ color: "#FFFFFF" }}>Guardar una copia de los datos</Text>
            </Pressable>
            {exportNote ? <Text style={{ color: "#AAAAAA" }}>{exportNote}</Text> : null}
          </>
        ) : (
          <ActivityIndicator color="#FFFFFF" />
        )}
      </View>
    );
  return (
    <Context.Provider value={store}>
      <PaletteContext.Provider value={palette}>
        {children}
        {codeWait && (
          <CodePrompt
            onConfirm={async (code) => {
              await api!.confirmCode(code);
              codeWait.resolve();
            }}
            onCancel={() => codeWait.reject(new Error("Se canceló: hacía falta el código de verificación."))}
          />
        )}
      </PaletteContext.Provider>
    </Context.Provider>
  );
}
export function useAdmin() {
  const value = useContext(Context);
  if (!value) throw new Error("AdminProvider ausente");
  return value;
}
/** The order being made. */
export function useDraft() {
  const draft = useContext(DraftContext);
  const setDraft = useContext(SetDraftContext);
  if (!draft) throw new Error("AdminProvider ausente");
  return { draft, setDraft };
}
/** Colours (11/12): WhatsApp's greys, measured on Mario's dark captures (page
 * 0A, search 22, buttons 2F, text AA) and iOS's own for light; never its green
 * but on the "+" (week.tsx). HAKI's blue stays for the main buttons. */
/** "Aire" keeps every surface, function and animation of the classic look;
 * only the header changes: a soft surface instead of the black (or, in dark
 * mode, white) block. `headerLight` says whether ink on the header is dark. */
const AIR = {
  dark: {
    dark: true,
    headerLight: false,
    design: "Aire" as const,
    headerBg: "#171717",
    headerInk: "#FFFFFF",
    headerMuted: "#AAAAAA",
    headerControl: "#2F2F2F",
    bg: "#0A0A0A",
    surface: "#171717",
    field: "#222222",
    ink: "#FFFFFF",
    muted: "#AAAAAA",
    line: "#222222",
    subtle: "#2F2F2F",
    blue: "#7BAFE4",
    action: "#18508C",
  },
  light: {
    dark: false,
    headerLight: true,
    design: "Aire" as const,
    headerBg: "#F4F4F4",
    headerInk: "#000000",
    headerMuted: "#6D6D72",
    headerControl: "#FFFFFF",
    bg: "#F4F4F4",
    surface: "#FFFFFF",
    field: "#FFFFFF",
    ink: "#000000",
    muted: "#6D6D72",
    line: "#E5E5EA",
    subtle: "#E5E5EA",
    blue: "#18508C",
    action: "#18508C",
  },
};
const CLASSIC = {
  dark: {
    dark: true,
    headerLight: true,
    design: "Clásico" as const,
    headerBg: "#FFFFFF",
    headerInk: "#000000",
    headerMuted: "#555555",
    headerControl: "#EEEEEE",
    bg: "#0A0A0A",
    surface: "#0A0A0A",
    field: "#222222",
    ink: "#FFFFFF",
    muted: "#AAAAAA",
    line: "#222222",
    subtle: "#2F2F2F",
    blue: "#7BAFE4",
    action: "#18508C",
  },
  light: {
    dark: false,
    headerLight: false,
    design: "Clásico" as const,
    headerBg: "#000000",
    headerInk: "#FFFFFF",
    headerMuted: "#C7C7C7",
    headerControl: "#2A2A2A",
    bg: "#F4F4F4",
    surface: "#FFFFFF",
    field: "#FFFFFF",
    ink: "#000000",
    muted: "#6D6D72",
    line: "#E5E5EA",
    subtle: "#E5E5EA",
    blue: "#18508C",
    action: "#18508C",
  },
};
type Palette =
  | (typeof AIR)["dark" | "light"]
  | (typeof CLASSIC)["dark" | "light"];
const paletteOf = (air: boolean, dark: boolean): Palette =>
  (air ? AIR : CLASSIC)[dark ? "dark" : "light"];

export function usePalette() {
  const palette = useContext(PaletteContext);
  if (!palette) throw new Error("AdminProvider ausente");
  return palette;
}
