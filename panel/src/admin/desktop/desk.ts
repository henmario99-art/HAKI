import { router, type Href } from "expo-router";
import { useSyncExternalStore } from "react";
import { localDate, type OrderStatus } from "../model";
import { usePalette } from "../store";

/** Desktop greys, WhatsApp-like: a quiet rail, a white list, a soft detail pane. */
export function useDesk() {
  const c = usePalette();
  return c.dark
    // Dark: WhatsApp-like charcoal greys instead of absolute black (PC only).
    ? { ...c, line: "#2B2B2B", rail: "#1E1E1E", list: "#171717", pane: "#131313", card: "#202020", bubble: "#232323", outgoing: "#2F2F2F", hover: "#242424", selected: "#2F2F2F", search: "#272727", strong: "#FFFFFF", onStrong: "#000000" }
    // Mario (17/12): the phone's #F4F4F4 under everything, white on top.
    : { ...c, rail: "#F4F4F4", list: "#F4F4F4", pane: "#F4F4F4", card: "#FFFFFF", bubble: "#FFFFFF", outgoing: "#E5E5E5", hover: "#EBEBEB", selected: "#E3E3E3", search: "#FFFFFF", strong: "#000000", onStrong: "#FFFFFF" };
}

export const sectionHomes = ["/", "/inventario", "/gastos", "/cobros", "/perfil"];

/** The section home a detail belongs to, so closing it returns to its list. */
export function homeForPath(path: string): Href {
  if (path.startsWith("/inventario") || path.startsWith("/prenda")) return "/inventario";
  if (path.startsWith("/gasto")) return "/gastos";
  if (path.startsWith("/cobros")) return "/cobros";
  if (path.startsWith("/perfil") || path.startsWith("/equipo") || path.startsWith("/respaldo") || path.startsWith("/archivadas") || path.startsWith("/cambios") || path.startsWith("/lista-negra") || path.startsWith("/tienda") || path.startsWith("/descuentos")) return "/perfil";
  return "/";
}

/** Closes whatever is open in the detail pane and shows that section's home. */
export function goHome(home: Href) {
  if (router.canDismiss()) router.dismissAll();
  router.navigate(home);
}

// ---------- tiny shared stores (desktop only) ----------

function store<T>(initial: T) {
  let value = initial;
  const subscribers = new Set<() => void>();
  return {
    get: () => value,
    set(next: T) {
      value = next;
      subscribers.forEach((notify) => notify());
    },
    subscribe(notify: () => void) {
      subscribers.add(notify);
      return () => subscribers.delete(notify);
    },
  };
}
const useStore = <T,>(s: ReturnType<typeof store<T>>) => useSyncExternalStore(s.subscribe, s.get, s.get);

/** Width of the icon rail, in points. */
export const RAIL_WIDTH = 68;
export const LIST_MIN = 300;
export const LIST_MAX = 620;
const LIST_KEY = "@haki/desktop/list-width";

function savedListWidth() {
  try {
    const saved = Number(globalThis.localStorage?.getItem(LIST_KEY));
    if (saved >= LIST_MIN && saved <= LIST_MAX) return saved;
  } catch {}
  return 400;
}

/** The list column can be resized like WhatsApp's; the width is remembered. */
export const listWidth = store(savedListWidth());
export function setListWidth(width: number) {
  const next = Math.round(Math.max(LIST_MIN, Math.min(LIST_MAX, width)));
  listWidth.set(next);
  try {
    globalThis.localStorage?.setItem(LIST_KEY, String(next));
  } catch {}
}
export const useListWidth = () => useStore(listWidth);
/** Left edge of the detail pane: sheets and messages stay inside it. */
export const usePaneLeft = () => RAIL_WIDTH + useListWidth();

/** Week shown by the dashboard (any day inside it). */
export const dashboardWeek = store(localDate());
export const useDashboardWeek = () => useStore(dashboardWeek);
let dashboardToday = dashboardWeek.get();
/** After midnight the dashboard moves to the new day, unless another week
 * was chosen. Called by the shell whenever "today" changes. */
export function followToday(today: string) {
  if (today === dashboardToday) return;
  if (dashboardWeek.get() === dashboardToday) dashboardWeek.set(today);
  dashboardToday = today;
}

export type Section = "ventas" | "inventario" | "gastos" | "cobros" | "dashboard" | "perfil";
export type SalesFilter = "" | OrderStatus | "pendientes";
/** A request from the dashboard to open a list with a filter applied. */
const sectionIntent = store<{ section: Section; filter: SalesFilter; week: string; nonce: number } | null>(null);
export const useSectionIntent = () => useStore(sectionIntent);
export function openSection(section: Section, filter: SalesFilter = "", week = dashboardWeek.get()) {
  sectionIntent.set({ section, filter, week, nonce: Date.now() });
}

/** Week (any day in it) and chosen day of the Ventas or Cobros list on
 * screen, so the resting pane summarizes exactly what is being looked at. */
export const listView = store<{ section: "ventas" | "cobros" | "gastos" | "inventario"; week: string; day: string } | null>(null);
export const useListView = () => useStore(listView);

/** Inventory list filter, shared with the summary pane: only one size, or
 * only low stock. */
export const inventoryFilter = store<{ size: "" | "S" | "M" | "L" | "XL"; low: boolean }>({ size: "", low: false });
export const useInventoryFilter = () => useStore(inventoryFilter);
export const LOW_STOCK = 3;

/** A status color mixed toward the list's background (0 = background,
 * 1 = the color), for tinted rows that keep the icon visible. */
export function tint(color: string, background: string, amount: number) {
  const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const a = rgb(color);
  const b = rgb(background);
  return `#${a.map((v, i) => Math.round(b[i] + (v - b[i]) * amount).toString(16).padStart(2, "0")).join("")}`;
}

/** Horizontal position of the last click, so messages appear on that side. */
export const lastPointerX = store(0);

/** Section shown by the shell; the resting pane shows the full dashboard for
 * "dashboard" and the weekly summary otherwise. */
export const activeSection = store<Section>("ventas");
export const useActiveSection = () => useStore(activeSection);

// ---------- dashboard periods ----------

/** A month as the owner defines it: any first and last day. */
export type BusinessMonth = { id: string; name: string; start: string; end: string };
const MONTHS_KEY = "@haki/desktop/months";

function savedMonths(): BusinessMonth[] {
  try {
    const parsed = JSON.parse(globalThis.localStorage?.getItem(MONTHS_KEY) ?? "[]") as BusinessMonth[];
    if (Array.isArray(parsed))
      return parsed.filter((m) => m && typeof m.id === "string" && /^\d{4}-\d{2}-\d{2}$/.test(m.start) && /^\d{4}-\d{2}-\d{2}$/.test(m.end) && m.start <= m.end);
  } catch {}
  return [];
}

export const businessMonths = store<BusinessMonth[]>(savedMonths());
export const useBusinessMonths = () => useStore(businessMonths);
function persistMonths(next: BusinessMonth[]) {
  const sorted = [...next].sort((a, b) => b.start.localeCompare(a.start));
  businessMonths.set(sorted);
  try {
    globalThis.localStorage?.setItem(MONTHS_KEY, JSON.stringify(sorted));
  } catch {}
}
export function saveBusinessMonth(month: BusinessMonth) {
  persistMonths([...businessMonths.get().filter((m) => m.id !== month.id), month]);
}
export function deleteBusinessMonth(id: string) {
  persistMonths(businessMonths.get().filter((m) => m.id !== id));
}

/** Weekly or monthly dashboard, and which month is open. */
export const dashboardMode = store<"week" | "month">("week");
export const useDashboardMode = () => useStore(dashboardMode);
export const selectedMonth = store<string>("");
export const useSelectedMonth = () => useStore(selectedMonth);
