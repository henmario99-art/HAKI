import { router, usePathname, type Href } from "expo-router";
import {
  Archive,
  Repeat,
  CalendarDays,
  ChartColumn,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  CloudDownload,
  CreditCard,
  House,
  LayoutGrid,
  Minus,
  Package,
  History,
  LockKeyhole,
  Pencil,
  Plus,
  ReceiptText,
  Search,
  Users,
  UserX,
  Store,
  TicketPercent,
  WandSparkles,
  X,
  type LucideIcon,
} from "@/admin/icons";
import { Children, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { FlatList, Pressable, ScrollView, TextInput, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";
import { ProfileImage } from "../avatar";
import {
  collectible,
  draftUnitPrice,
  localDate,
  salePrice,
  money, mostStockFirst,
  nextStatus,
  ORDER_STATUSES,
  CARRIERS,
  orderCommission,
  shiftDate,
  SIZES,
  weekDates,
  type Carrier,
  type Order,
  type Product,
  type Size,
  unitsLeft,
} from "../model";
import { OrderSubline, statusAppearance } from "../sales";
import { RepairsNotice } from "../settings";
import { useDayState, useToday } from "../today";
import { useAdmin, useDraft } from "../store";
import { collectionNames, matchesFilter, PICKER_FILTERS, type PickerFilter } from "../product-filters";
import { DateField, Photo, T, useFeedback, useTask } from "../ui";
import { rangeDays } from "./period-stats";
import {
  activeSection,
  businessMonths,
  dashboardMode,
  dashboardWeek,
  followToday,
  deleteBusinessMonth,
  saveBusinessMonth,
  selectedMonth,
  useBusinessMonths,
  useDashboardMode,
  useSelectedMonth,
  type BusinessMonth,
  goHome,
  lastPointerX,
  listView,
  inventoryFilter,
  useInventoryFilter,
  LOW_STOCK,
  tint,
  LIST_MAX,
  LIST_MIN,
  listWidth,
  openSection,
  RAIL_WIDTH,
  sectionHomes,
  setListWidth,
  useDashboardWeek,
  useDesk,
  useListWidth,
  useSectionIntent,
  type SalesFilter,
  type Section,
} from "./desk";
import { PasteQuoteButton } from "../paste-quote";
import { EntranceSection, ScreenEntrance } from "../startup";
import { isPending, orderDay } from "./week-stats";

export { useDesk } from "./desk";

type SearchInput = React.ComponentRef<typeof TextInput>;

const sections: { key: Exclude<Section, "perfil">; label: string; icon: LucideIcon; home: Href }[] = [
  { key: "ventas", label: "Ventas", icon: House, home: "/" },
  { key: "inventario", label: "Inventario", icon: LayoutGrid, home: "/inventario" },
  { key: "gastos", label: "Gastos", icon: ReceiptText, home: "/gastos" },
  { key: "cobros", label: "Cobros", icon: CreditCard, home: "/cobros" },
  { key: "dashboard", label: "Dashboard", icon: ChartColumn, home: "/" },
];
const railOrder: (Exclude<Section, "perfil"> | "divider")[] = ["ventas", "cobros", "inventario", "gastos", "divider", "dashboard"];
const homeOf = (section: Section): Href =>
  section === "perfil" ? "/perfil" : sections.find((s) => s.key === section)!.home;

function sectionFromPath(path: string): Section {
  if (path.startsWith("/inventario") || path.startsWith("/prenda")) return "inventario";
  if (path.startsWith("/gasto")) return "gastos";
  if (path.startsWith("/cobros")) return "cobros";
  if (path.startsWith("/perfil") || path.startsWith("/equipo") || path.startsWith("/actividad") || path.startsWith("/respaldo") || path.startsWith("/archivadas") || path.startsWith("/cambios") || path.startsWith("/lista-negra") || path.startsWith("/descuentos")) return "perfil";
  return "ventas";
}

/** Opens a detail in the right pane. From a section home it pushes; from
 * another detail it replaces, so the stack never piles up while browsing. */
function openDetail(path: string, href: Href) {
  if (sectionHomes.includes(path)) router.push(href);
  else router.replace(href);
}

/** Desktop-only page styles: thin grey scrollbars that show on hover, and no
 * focus ring around text fields (the caret alone marks where you type). */
const deskCss = `
[data-testid="desktop-shell"] * { scrollbar-width: thin; scrollbar-color: transparent transparent; }
[data-testid="desktop-shell"] *:hover { scrollbar-color: rgba(128,128,128,.45) transparent; }
[data-testid="desktop-shell"] *::-webkit-scrollbar { width: 6px; height: 6px; }
[data-testid="desktop-shell"] *::-webkit-scrollbar-track { background: transparent; }
[data-testid="desktop-shell"] *::-webkit-scrollbar-button { display: none; height: 0; }
[data-testid="desktop-shell"] *::-webkit-scrollbar-thumb { background: transparent; border-radius: 3px; }
[data-testid="desktop-shell"] *:hover::-webkit-scrollbar-thumb { background: rgba(128,128,128,.45); }
input, textarea { outline: none !important; box-shadow: none !important; }
`;

type ListApi = { hrefs: Href[]; selected: number };

/** Three columns: icon rail, resizable chat-style list and the routed pane. */
export function DesktopShell({ children }: { children: ReactNode }) {
  const d = useDesk();
  const path = usePathname();
  const width = useListWidth();
  const [section, setSection] = useState<Section>(() => sectionFromPath(path));
  const intent = useSectionIntent();
  const searchRef = useRef<SearchInput>(null);
  const listRef = useRef<ListApi>({ hrefs: [], selected: -1 });
  // The dashboard week follows the new day after midnight.
  const today = useToday();
  useEffect(() => followToday(today), [today]);
  const picking = path.startsWith("/nuevo");

  // Page styles, pointer side for messages, and keyboard shortcuts (web only).
  useEffect(() => {
    if (process.env.EXPO_OS !== "web") return;
    const style = document.createElement("style");
    style.textContent = deskCss;
    document.head.appendChild(style);
    const onPointer = (event: PointerEvent) => lastPointerX.set(event.clientX);
    window.addEventListener("pointerdown", onPointer, true);
    return () => {
      style.remove();
      window.removeEventListener("pointerdown", onPointer, true);
    };
  }, []);

  // A dashboard button switches section (adjusted during render, once per request).
  const [seenIntent, setSeenIntent] = useState(0);
  if (intent && intent.nonce !== seenIntent) {
    setSeenIntent(intent.nonce);
    setSection(intent.section);
    activeSection.set(intent.section);
  }

  useEffect(() => {
    if (process.env.EXPO_OS !== "web") return;
    const onKey = (event: KeyboardEvent) => {
      const typing = (event.target as HTMLElement | null)?.tagName?.match(/INPUT|TEXTAREA/);
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        searchRef.current?.focus();
        return;
      }
      if (event.key === "Escape") {
        if (typing) (event.target as HTMLElement).blur();
        else goHome(homeOf(section));
        return;
      }
      if (typing || (event.key !== "ArrowDown" && event.key !== "ArrowUp")) return;
      const { hrefs, selected } = listRef.current;
      if (!hrefs.length) return;
      event.preventDefault();
      const next = Math.max(0, Math.min(hrefs.length - 1, selected + (event.key === "ArrowDown" ? 1 : -1)));
      if (next !== selected) openDetail(window.location.pathname, hrefs[next]);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [section]);

  // The resting pane follows the section (dashboard or weekly summary).
  useEffect(() => {
    activeSection.set(section);
  }, [section]);

  const choose = (next: Section) => {
    setSection(next);
    activeSection.set(next);
    goHome(homeOf(next));
  };

  return (
    <View testID="desktop-shell" style={{ flex: 1, flexDirection: "row", backgroundColor: d.pane }}>
      {/* "dashboard" also lives at "/", so it is chosen from the rail only. */}
      <Rail section={picking ? "ventas" : section} onChoose={choose} />
      <View testID="desktop-list" style={{ width, backgroundColor: d.list, borderRightWidth: 1, borderColor: d.line }}>
        {/* Replays the rows' entrance on load and on every section change. */}
        <ScreenEntrance key={picking ? "picker" : section} focused>
        {picking ? (
          <ProductPicker searchRef={searchRef} />
        ) : (
          <>
            {section === "ventas" && <SalesList searchRef={searchRef} listRef={listRef} />}
            {section === "cobros" && <CollectionsList searchRef={searchRef} listRef={listRef} />}
            {section === "gastos" && <ExpensesList searchRef={searchRef} listRef={listRef} />}
            {section === "inventario" && <InventoryList searchRef={searchRef} listRef={listRef} />}
            {section === "dashboard" && <DashboardList />}
            {section === "perfil" && <ProfileList listRef={listRef} />}
          </>
        )}
        </ScreenEntrance>
      </View>
      <ResizeHandle />
      <View testID="desktop-detail" style={{ flex: 1, minWidth: 0, backgroundColor: d.pane }}>
        {children}
      </View>
    </View>
  );
}

/** Drag the list's right edge to resize it, as in WhatsApp. */
function ResizeHandle() {
  const d = useDesk();
  const width = useListWidth();
  const [hover, setHover] = useState(false);
  const [dragging, setDragging] = useState(false);
  const start = (event: { nativeEvent: { clientX?: number; pageX?: number } }) => {
    if (process.env.EXPO_OS !== "web") return;
    const originX = event.nativeEvent.clientX ?? event.nativeEvent.pageX ?? 0;
    const originWidth = listWidth.get();
    setDragging(true);
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    const move = (e: PointerEvent) => setListWidth(originWidth + e.clientX - originX);
    const up = () => {
      setDragging(false);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };
  return (
    <View
      testID="desktop-resize"
      accessibilityLabel={`Ancho de la lista, entre ${LIST_MIN} y ${LIST_MAX}`}
      onPointerDown={start}
      onPointerEnter={() => setHover(true)}
      onPointerLeave={() => setHover(false)}
      style={{
        position: "absolute",
        top: 0,
        bottom: 0,
        left: RAIL_WIDTH + width - 3,
        width: 7,
        zIndex: 20,
        cursor: "col-resize",
        backgroundColor: hover || dragging ? d.line : "transparent",
      } as object}
    />
  );
}

function Rail({ section, onChoose }: { section: Section; onChoose: (s: Section) => void }) {
  const d = useDesk();
  const { state } = useAdmin();
  const initials = state.profile.name.trim().split(/\s+/).slice(0, 2).map((n) => n[0]).join("").toUpperCase();
  return (
    <View
      testID="desktop-rail"
      style={{ width: RAIL_WIDTH, alignItems: "center", paddingTop: 18, paddingBottom: 14, gap: 8, backgroundColor: d.rail, borderRightWidth: 1, borderColor: d.line, zIndex: 30, overflow: "visible" }}
    >
      {/* Daily work first, then the dashboard apart; the profile at the foot. */}
      {railOrder.map((key) => {
        if (key === "divider")
          return <View key={key} style={{ width: 28, height: 1, backgroundColor: d.line, marginVertical: 6 }} />;
        const { label, icon: Icon } = sections.find((s) => s.key === key)!;
        return (
          <RailButton key={key} label={label} active={section === key} onPress={() => onChoose(key)}>
            <Icon size={22} color={d.ink} strokeWidth={section === key ? 2.3 : 1.7} />
          </RailButton>
        );
      })}
      <View style={{ flex: 1 }} />
      <RailButton label="Perfil" active={section === "perfil"} onPress={() => onChoose("perfil")}>
        {state.profile.photo ? (
          <ProfileImage size={34} ring={section === "perfil" ? d.ink : undefined} />
        ) : (
          <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: d.selected, alignItems: "center", justifyContent: "center" }}>
            <T size={12} weight="700">{initials}</T>
          </View>
        )}
      </RailButton>
    </View>
  );
}

/** Rail icon: its screen's name appears on hover, and it springs when pressed. */
function RailButton({ label, active, onPress, children }: { label: string; active: boolean; onPress: () => void; children: ReactNode }) {
  const d = useDesk();
  const [hover, setHover] = useState(false);
  const scale = useSharedValue(1);
  const press = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  return (
    <View style={{ overflow: "visible", zIndex: hover ? 40 : 1 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ selected: active }}
        onPress={onPress}
        onHoverIn={() => setHover(true)}
        onHoverOut={() => setHover(false)}
        onPressIn={() => scale.set(withSpring(0.86, { damping: 14, stiffness: 420 }))}
        onPressOut={() => scale.set(withSpring(1, { damping: 11, stiffness: 300 }))}
      >
        <Animated.View
          style={[
            { width: 46, height: 46, borderRadius: 23, alignItems: "center", justifyContent: "center", backgroundColor: active ? d.selected : hover ? d.hover : "transparent" },
            press,
          ]}
        >
          {children}
        </Animated.View>
      </Pressable>
      {hover && (
        <View
          pointerEvents="none"
          style={{ position: "absolute", left: 54, top: 9, paddingHorizontal: 10, height: 28, borderRadius: 8, justifyContent: "center", backgroundColor: d.strong, boxShadow: "0px 4px 14px rgba(0,0,0,.18)" }}
        >
          <T size={12} weight="700" color={d.onStrong} style={{ whiteSpace: "nowrap" } as object}>{label}</T>
        </View>
      )}
    </View>
  );
}

// ---------- shared list pieces ----------

function ListHeader({ title, action, onBack, extra }: { title: string; action?: { label: string; onPress: () => void }; onBack?: () => void; extra?: ReactNode }) {
  const d = useDesk();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 18, paddingTop: 18, paddingBottom: 10 }}>
      {onBack && (
        <IconTap label="Cancelar pedido" onPress={onBack}><X size={19} color={d.ink} /></IconTap>
      )}
      <T size={24} weight="700" style={{ letterSpacing: -0.6, flex: 1 }}>{title}</T>
      {extra}
      {action && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={action.label}
          onPress={action.onPress}
          style={({ pressed }) => ({ width: 36, height: 36, borderRadius: 18, backgroundColor: d.strong, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.7 : 1 })}
        >
          <Plus size={19} color={d.onStrong} strokeWidth={2.2} />
        </Pressable>
      )}
    </View>
  );
}

/** As in the phone app, the week is behind a button (Mario, 14/12): the list
 * opens on the whole week, with the calendar out of the way. */
function WeekButton({ shown, onToggle }: { shown: boolean; onToggle: () => void }) {
  const d = useDesk();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={shown ? "Ocultar semana" : "Mostrar semana"}
      accessibilityState={{ expanded: shown }}
      onPress={onToggle}
      style={(state) => ({
        width: 36,
        height: 36,
        borderRadius: 18,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: shown ? d.selected : (state as { hovered?: boolean }).hovered ? d.hover : d.search,
        opacity: state.pressed ? 0.7 : 1,
      })}
    >
      <CalendarDays size={18} color={d.ink} strokeWidth={shown ? 2.2 : 1.8} />
    </Pressable>
  );
}

function SearchBox({ inputRef, value, onChange, placeholder }: { inputRef: React.RefObject<SearchInput | null>; value: string; onChange: (v: string) => void; placeholder: string }) {
  const d = useDesk();
  return (
    <View style={{ marginHorizontal: 14, marginBottom: 10, height: 38, borderRadius: 19, backgroundColor: d.search, flexDirection: "row", alignItems: "center", paddingHorizontal: 12, gap: 8 }}>
      <Search size={16} color={d.muted} />
      <TextInput
        ref={inputRef}
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={d.muted}
        accessibilityLabel={placeholder}
        style={{ flex: 1, height: 38, color: d.ink, fontFamily: "DM Sans", fontSize: 14, outlineStyle: "none" } as object}
      />
      {!!value && (
        <Pressable accessibilityRole="button" accessibilityLabel="Borrar búsqueda" onPress={() => onChange("")}>
          <X size={15} color={d.muted} />
        </Pressable>
      )}
    </View>
  );
}

function Pill({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const d = useDesk();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={(state) => ({
        paddingHorizontal: 12,
        height: 30,
        borderRadius: 15,
        justifyContent: "center",
        backgroundColor: selected ? d.selected : (state as { hovered?: boolean }).hovered ? d.hover : "transparent",
        borderWidth: 1,
        borderColor: selected ? d.selected : d.line,
      })}
    >
      <T size={12} weight={selected ? "700" : "500"}>{label}</T>
    </Pressable>
  );
}

function Pills({ children }: { children: ReactNode }) {
  return (
    <View style={{ paddingBottom: 4 }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 6, paddingHorizontal: 14, paddingVertical: 10 }}>
        {children}
      </ScrollView>
    </View>
  );
}

/** The week as one compact row. Tapping the selected day clears it. */
function WeekStrip({ date, selected, onSelect, onChangeWeek }: { date: string; selected: string; onSelect?: (d: string) => void; onChangeWeek: (d: string) => void }) {
  const d = useDesk();
  const days = weekDates(date);
  const today = localDate();
  const month = new Date(`${date}T12:00:00`).toLocaleDateString("es-SV", { month: "long", year: "numeric" });
  return (
    <View style={{ paddingHorizontal: 10, paddingBottom: 4 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 6, paddingBottom: 4 }}>
        <T size={12} weight="600" color={d.muted}>{month}</T>
        <View style={{ flexDirection: "row", gap: 2 }}>
          <IconTap label="Semana anterior" onPress={() => onChangeWeek(shiftDate(date, -7))}><ChevronLeft size={17} color={d.ink} /></IconTap>
          <IconTap label="Semana siguiente" onPress={() => onChangeWeek(shiftDate(date, 7))}><ChevronRight size={17} color={d.ink} /></IconTap>
        </View>
      </View>
      <View style={{ flexDirection: "row" }}>
        {days.map((day, i) => {
          const active = day === selected;
          return (
            <Pressable
              key={day}
              accessibilityRole="button"
              accessibilityLabel={`Día ${day}`}
              accessibilityState={{ selected: active }}
              disabled={!onSelect}
              onPress={() => onSelect?.(active ? "" : day)}
              style={{ flex: 1, alignItems: "center", paddingVertical: 6, gap: 2 }}
            >
              <T size={10} weight="700" color={d.muted}>{["L", "M", "M", "J", "V", "S", "D"][i]}</T>
              <T size={15} weight={active || day === today ? "700" : "500"} color={active || !selected ? d.ink : d.muted}>{Number(day.slice(-2))}</T>
              <View style={{ width: 4, height: 4, borderRadius: 2, marginTop: 1, backgroundColor: active ? d.ink : "transparent" }} />
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function IconTap({ label, onPress, children }: { label: string; onPress: () => void; children: ReactNode }) {
  const d = useDesk();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={(state) => ({ width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center", backgroundColor: (state as { hovered?: boolean }).hovered ? d.hover : "transparent" })}
    >
      {children}
    </Pressable>
  );
}

/** One chat-like row: round avatar, title and meta on two lines. An avatar
 * that is its own button (the status icon) sits beside the row's button,
 * never inside it. */
function Row({ avatar, avatarIsButton = false, title, meta, subtitle, trailing, selected, onPress, label, tone }: {
  avatar: ReactNode; avatarIsButton?: boolean; title: string; meta?: string; subtitle: ReactNode; trailing?: string; selected: boolean; onPress: () => void; label: string;
  /** Tints the whole card (orders take their icon's color): the icon's
   * light circle color, and its strong color for dark mode. */
  tone?: { bg: string; ink: string };
}) {
  const d = useDesk();
  const [hover, setHover] = useState(false);
  // Tinted cards: lighter than the icon's circle so the icon still shows;
  // hover and selection deepen the tint. In dark mode the tint is subtle.
  const strength = d.dark ? [0.14, 0.2, 0.28] : [0.6, 0.8, 1];
  const fill = tone
    ? tint(d.dark ? tone.ink : tone.bg, d.list, strength[selected ? 2 : hover ? 1 : 0])
    : selected ? d.selected : hover ? d.hover : "transparent";
  return (
    <View>
    <View
      onPointerEnter={() => setHover(true)}
      onPointerLeave={() => setHover(false)}
      style={{ flexDirection: "row", alignItems: "center", marginHorizontal: 8, paddingLeft: 14, borderRadius: 16, borderCurve: "continuous", backgroundColor: fill }}
    >
      {avatarIsButton ? (
        avatar
      ) : (
        <Pressable accessible={false} focusable={false} onPress={onPress}>{avatar}</Pressable>
      )}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ selected }}
        onPress={onPress}
        style={{ flex: 1, minWidth: 0, marginLeft: 14, paddingVertical: 18, paddingRight: 16, gap: 5 }}
      >
        <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
          <T size={16} weight="700" lines={1} style={{ flex: 1 }}>{title}</T>
          {meta && <T size={12} color={d.muted}>{meta}</T>}
        </View>
        <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
          {typeof subtitle === "string" ? <T size={14} color={d.muted} lines={1} style={{ flex: 1 }}>{subtitle}</T> : <View style={{ flex: 1, minWidth: 0 }}>{subtitle}</View>}
          {trailing && <T size={14} weight="600" style={{ fontVariant: ["tabular-nums"] }}>{trailing}</T>}
        </View>
      </Pressable>
    </View>
    <View style={{ height: 6 }} />
    </View>
  );
}

function RoundIcon({ icon: Icon, bg, color }: { icon: LucideIcon; bg: string; color: string }) {
  return (
    <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: bg, alignItems: "center", justifyContent: "center" }}>
      <Icon size={23} color={color} strokeWidth={1.8} />
    </View>
  );
}

/** Web version of the app's entrance: each row fades in and slides into place
 * one after another (same timing as the phone's EntranceSection). */
function Staggered({ children }: { children: ReactNode }) {
  return (
    <>
      {Children.toArray(children).map((child, i) => (
        <EntranceSection key={(child as { key?: string | null }).key ?? i} delay={40 + Math.min(i, 10) * 35}>
          {child}
        </EntranceSection>
      ))}
    </>
  );
}

function EmptyList({ title }: { title: string }) {
  const d = useDesk();
  return (
    <View style={{ alignItems: "center", paddingVertical: 48, paddingHorizontal: 24 }}>
      <T size={14} color={d.muted} style={{ textAlign: "center" }}>{title}</T>
    </View>
  );
}

const shortDay = (date: string) =>
  date === localDate()
    ? "Hoy"
    : new Date(`${date}T12:00:00`).toLocaleDateString("es-SV", { weekday: "short", day: "numeric" });

/** Keeps the shell's keyboard navigation in sync with what is on screen. */
function useListApi(listRef: React.RefObject<ListApi>, hrefs: { href: Href; path: string }[]) {
  const path = usePathname();
  const selected = hrefs.findIndex((item) => item.path === path);
  const targets = hrefs.map((item) => item.href);
  useEffect(() => {
    listRef.current = { hrefs: targets, selected };
  });
  return { path, selected };
}

/** Applies a dashboard request (week and filter) once to this list. */
function useIntent(section: Section, apply: (filter: SalesFilter, week: string) => void) {
  const intent = useSectionIntent();
  const seen = useRef(0);
  useEffect(() => {
    if (!intent || intent.section !== section || intent.nonce === seen.current) return;
    seen.current = intent.nonce;
    apply(intent.filter, intent.week);
  });
}

type ListProps = { searchRef: React.RefObject<SearchInput | null>; listRef: React.RefObject<ListApi> };

// ---------- Ventas ----------

function SalesList({ searchRef, listRef }: ListProps) {
  const { state, startOrder } = useAdmin();
  const [date, setDate] = useDayState();
  const [selected, setSelected] = useState("");
  const [status, setStatus] = useState<SalesFilter>("");
  const [query, setQuery] = useState("");
  const [weekShown, setWeekShown] = useState(false);
  useIntent("ventas", (filter, week) => {
    setDate(week);
    setSelected("");
    setStatus(filter);
    // Another week than this one: the calendar says which.
    if (!weekDates(week).includes(localDate())) setWeekShown(true);
  });
  const days = weekDates(date);
  const q = query.trim().toLowerCase();
  // Archived sales live in Perfil → Ventas archivadas.
  const orders = state.orders
    .filter((o) => !o.archived && (selected ? orderDay(o) === selected : days.includes(orderDay(o))))
    .filter((o) => !status || (status === "pendientes" ? isPending(o) : o.status === status))
    .filter((o) => !q || o.customer.toLowerCase().includes(q) || o.number.toLowerCase().includes(q))
    .sort((a, b) => orderDay(b).localeCompare(orderDay(a)) || b.createdDate.localeCompare(a.createdDate));
  const items = orders.map((o) => ({ href: { pathname: "/pedido/[id]", params: { id: o.id } } as Href, path: `/pedido/${o.id}` }));
  const { path, selected: active } = useListApi(listRef, items);
  // The right pane's summary follows the week (or day) shown here.
  useEffect(() => listView.set({ section: "ventas", week: date, day: selected }), [date, selected]);
  return (
    <>
      <ListHeader title="Ventas" extra={<WeekButton shown={weekShown} onToggle={() => setWeekShown(!weekShown)} />} action={{ label: "Nuevo pedido", onPress: () => { startOrder(selected || undefined); openDetail(path, "/nuevo"); } }} />
      {weekShown && <WeekStrip date={date} selected={selected} onSelect={setSelected} onChangeWeek={(next) => { setDate(next); setSelected(""); }} />}
      <SearchBox inputRef={searchRef} value={query} onChange={setQuery} placeholder="Buscar cliente o pedido" />
      <Pills>
        <Pill label="Todos" selected={!status} onPress={() => setStatus("")} />
        {status === "pendientes" && <Pill label="Pendientes" selected onPress={() => setStatus("")} />}
        {ORDER_STATUSES.map((s) => (
          <Pill key={s} label={s === "No retirado" ? "No retiro" : s} selected={status === s} onPress={() => setStatus(status === s ? "" : s)} />
        ))}
      </Pills>
      <ScrollView style={{ flex: 1 }}>
        <Staggered>
          {orders.map((o, i) => (
            <OrderListRow key={o.id} order={o} selected={i === active} onPress={() => openDetail(path, items[i].href)} />
          ))}
        </Staggered>
        {!orders.length && <EmptyList title="No hay pedidos en estas fechas." />}
      </ScrollView>
    </>
  );
}

/** Order row. Its round icon works as in the app: one click advances the
 * status (or, in Cobros, confirms or reverts the collection). */
function OrderListRow({ order, selected, onPress, collection = false }: { order: Order; selected: boolean; onPress: () => void; collection?: boolean }) {
  const d = useDesk();
  const { mutate } = useAdmin();
  const task = useTask();
  const look = statusAppearance[order.status];
  const paid = order.payment === "En caja";
  // One tap stops at Entregado: No retirado is only chosen in the order.
  const next = nextStatus(order.status);
  const Icon = collection ? (paid ? CircleCheck : Package) : look.icon;
  const iconLabel = collection
    ? `${paid ? "Revertir cobro" : "Confirmar cobro"} de ${order.customer}`
    : next
      ? `Marcar pedido de ${order.customer} como ${next}`
      : `Pedido de ${order.customer}: ${order.status}`;
  const icon = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={iconLabel}
      disabled={!!order.archived || (!collection && !next)}
      onPress={() =>
        void task.run(
          () =>
            collection
              ? mutate({ type: "toggle-payment", id: order.id, at: localDate() })
              : mutate({ type: "advance-status", id: order.id }),
          collection ? (paid ? "Cobro pendiente" : "Dinero en caja") : next ? `Pedido ${next.toLowerCase()}` : undefined,
        )
      }
      style={(state) => ({ borderRadius: 22, opacity: state.pressed ? 0.6 : 1, transform: [{ scale: (state as { hovered?: boolean }).hovered && (collection || next) ? 1.06 : 1 }] })}
    >
      {/* Same colors as the app: status tints, and green once collected. */}
      {collection ? (
        <RoundIcon icon={Icon} bg={paid ? PAID.bg : TO_COLLECT.bg} color={paid ? PAID.ink : TO_COLLECT.ink} />
      ) : (
        <RoundIcon icon={Icon} bg={look.bg} color={look.color} />
      )}
    </Pressable>
  );
  return (
    <Row
      label={`Pedido de ${order.customer}`}
      selected={selected}
      onPress={onPress}
      avatar={icon}
      avatarIsButton
      // The whole card takes the icon's color (Cobros: green once collected).
      tone={collection ? (paid ? PAID : TO_COLLECT) : { bg: look.bg, ink: look.color }}
      title={order.customer}
      subtitle={
        collection
          ? `${order.destination} · ${order.number}${orderCommission(order) ? ` · comisión C807 ${money(orderCommission(order))}` : ""}`
          // The coloured icon already tells the status.
          : <OrderSubline order={order} color={d.muted} />
      }
      trailing={money(order.total)}
    />
  );
}

// ---------- Cobros ----------

/** Cobros colors: yellow while the money is pending, green once collected. */
const TO_COLLECT = { bg: "#FBF0C2", ink: "#8A6D0B" };
const PAID = { bg: "#E7F2E9", ink: "#3F7650" };

function CollectionsList({ searchRef, listRef }: ListProps) {
  const { state } = useAdmin();
  const [date, setDate] = useDayState();
  const [selected, setSelected] = useState("");
  const [carrier, setCarrier] = useState<Carrier>("Pedidos Express");
  // Collected orders stay in the list (they turn green); the pills only narrow it.
  const [payment, setPayment] = useState<"" | "Pendiente" | "En caja">("");
  const [query, setQuery] = useState("");
  const [weekShown, setWeekShown] = useState(false);
  useIntent("cobros", (_, week) => {
    setDate(week);
    setSelected("");
    setPayment("");
    if (!weekDates(week).includes(localDate())) setWeekShown(true);
  });
  const days = weekDates(date);
  const q = query.trim().toLowerCase();
  const orders = state.orders
    // Only orders already picked up (Entregado) and not cancelled.
    .filter((o) => collectible(o) && days.includes(o.pickupDate) && o.carrier === carrier && (!payment || o.payment === payment))
    .filter((o) => !selected || o.pickupDate === selected)
    .filter((o) => !q || o.customer.toLowerCase().includes(q) || o.destination.toLowerCase().includes(q))
    .sort((a, b) => a.pickupDate.localeCompare(b.pickupDate) || a.number.localeCompare(b.number));
  const items = orders.map((o) => ({ href: { pathname: "/pedido/[id]", params: { id: o.id } } as Href, path: `/pedido/${o.id}` }));
  const { path, selected: active } = useListApi(listRef, items);
  useEffect(() => listView.set({ section: "cobros", week: date, day: selected }), [date, selected]);
  return (
    <>
      <ListHeader title="Cobros" extra={<WeekButton shown={weekShown} onToggle={() => setWeekShown(!weekShown)} />} />
      {weekShown && <WeekStrip date={date} selected={selected} onSelect={setSelected} onChangeWeek={(next) => { setDate(next); setSelected(""); }} />}
      <SearchBox inputRef={searchRef} value={query} onChange={setQuery} placeholder="Buscar cliente o destino" />
      <Pills>
        {CARRIERS.map((value) => (
          <Pill key={value} label={value} selected={carrier === value} onPress={() => setCarrier(value)} />
        ))}
        <Pill label="Pendiente" selected={payment === "Pendiente"} onPress={() => setPayment(payment === "Pendiente" ? "" : "Pendiente")} />
        <Pill label="En caja" selected={payment === "En caja"} onPress={() => setPayment(payment === "En caja" ? "" : "En caja")} />
      </Pills>
      <ScrollView style={{ flex: 1 }}>
        <Staggered>
          {orders.map((o, i) => (
            <OrderListRow key={o.id} order={o} collection selected={i === active} onPress={() => openDetail(path, items[i].href)} />
          ))}
        </Staggered>
        {!orders.length && <EmptyList title="No hay cobros en estas fechas." />}
      </ScrollView>
    </>
  );
}

// ---------- Gastos ----------

function ExpensesList({ searchRef, listRef }: ListProps) {
  const d = useDesk();
  const { state } = useAdmin();
  const [date, setDate] = useDayState();
  const [selected, setSelected] = useState("");
  const [category, setCategory] = useState("");
  const [query, setQuery] = useState("");
  const [weekShown, setWeekShown] = useState(false);
  const days = weekDates(date);
  const q = query.trim().toLowerCase();
  const weekly = state.expenses.filter((e) => days.includes(e.date));
  const categories = [...new Set(weekly.map((e) => e.category))];
  const entries = weekly
    .filter((e) => !selected || e.date === selected)
    .filter((e) => !category || e.category === category)
    .filter((e) => !q || e.description.toLowerCase().includes(q) || e.category.toLowerCase().includes(q))
    .sort((a, b) => b.date.localeCompare(a.date));
  const items = entries.map((e) => ({ href: { pathname: "/gasto/[id]", params: { id: e.id } } as Href, path: `/gasto/${e.id}` }));
  const { path, selected: active } = useListApi(listRef, items);
  useEffect(() => listView.set({ section: "gastos", week: date, day: selected }), [date, selected]);
  return (
    <>
      <ListHeader title="Gastos" extra={<WeekButton shown={weekShown} onToggle={() => setWeekShown(!weekShown)} />} action={{ label: "Nuevo gasto", onPress: () => openDetail(path, { pathname: "/gasto/[id]", params: { id: "nuevo" } }) }} />
      {weekShown && <WeekStrip date={date} selected={selected} onSelect={setSelected} onChangeWeek={(next) => { setDate(next); setSelected(""); setCategory(""); }} />}
      <SearchBox inputRef={searchRef} value={query} onChange={setQuery} placeholder="Buscar gasto" />
      <Pills>
        <Pill label="Todos" selected={!category} onPress={() => setCategory("")} />
        {categories.map((value) => (
          <Pill key={value} label={value} selected={category === value} onPress={() => setCategory(category === value ? "" : value)} />
        ))}
      </Pills>
      <ScrollView style={{ flex: 1 }}>
        <Staggered>
        {entries.map((e, i) => (
          <Row
            key={e.id}
            label={`Gasto ${e.description || e.category}`}
            selected={i === active}
            onPress={() => openDetail(path, items[i].href)}
            avatar={<RoundIcon icon={ReceiptText} bg={d.selected} color={d.ink} />}
            title={e.description || e.category}
            meta={shortDay(e.date)}
            subtitle={`${e.category} · ${e.method}`}
            trailing={money(e.amount)}
          />
        ))}
        </Staggered>
        {!entries.length && <EmptyList title="Sin gastos registrados en estas fechas." />}
      </ScrollView>
    </>
  );
}

// ---------- Inventario ----------

function InventoryList({ searchRef, listRef }: ListProps) {
  const { state } = useAdmin();
  const [query, setQuery] = useState("");
  const [hidden, setHidden] = useState(false);
  const { size, low } = useInventoryFilter();
  const q = query.trim().toLowerCase();
  const products = useMemo(
    () =>
      mostStockFirst(state.products)
        .filter((p) => !q || p.name.toLowerCase().includes(q) || p.code.toLowerCase().includes(q))
        .filter((p) => (low ? unitsLeft(p) <= LOW_STOCK : true))
        .filter((p) => (size ? p.stock[size] > 0 : true))
        .filter((p) => (hidden ? !p.visible : true)),
    [state.products, q, low, size, hidden],
  );
  const items = useMemo(
    () => products.map((p) => ({ href: { pathname: "/prenda/[id]", params: { id: p.id } } as Href, path: `/prenda/${p.id}` })),
    [products],
  );
  const { path, selected: active } = useListApi(listRef, items);
  useEffect(() => listView.set({ section: "inventario", week: "", day: "" }), []);
  const setFilter = (next: Partial<{ size: "" | Size; low: boolean }>) => inventoryFilter.set({ size, low, ...next });
  return (
    <>
      <ListHeader title="Inventario" action={{ label: "Nueva prenda", onPress: () => openDetail(path, { pathname: "/prenda/[id]", params: { id: "nueva" } }) }} />
      <SearchBox inputRef={searchRef} value={query} onChange={setQuery} placeholder="Buscar prenda o código" />
      <Pills>
        <Pill label="Todas" selected={!low && !size && !hidden} onPress={() => { setFilter({ size: "", low: false }); setHidden(false); }} />
        {SIZES.map((s) => (
          <Pill key={s} label={`Solo ${s}`} selected={size === s} onPress={() => setFilter({ size: size === s ? "" : s })} />
        ))}
        <Pill label="Pocas unidades" selected={low} onPress={() => setFilter({ low: !low })} />
        <Pill label="Ocultas" selected={hidden} onPress={() => setHidden(!hidden)} />
      </Pills>
      <FlatList
        style={{ flex: 1 }}
        data={products}
        keyExtractor={(p) => p.id}
        initialNumToRender={12}
        maxToRenderPerBatch={10}
        windowSize={7}
        removeClippedSubviews
        renderItem={({ item: p, index: i }) => {
          const stock = size ? p.stock[size] : unitsLeft(p);
          const row = (
            <Row
              label={`Prenda ${p.name}`}
              selected={i === active}
              onPress={() => openDetail(path, items[i].href)}
              avatar={
                <View style={{ width: 52, height: 52, borderRadius: 26, overflow: "hidden" }}>
                  <Photo uri={p.images?.[0]} index={p.photos[0]} size={52} />
                </View>
              }
              title={p.name}
              meta={p.code}
              subtitle={`${stock} ${stock === 1 ? "unidad" : "unidades"}${size ? ` en ${size}` : ""}${p.visible ? "" : " · Oculta"}`}
              trailing={money(salePrice(state, p))}
            />
          );
          // Only the first rows animate in; the rest stay plain for smooth scrolling.
          return i < 10 ? <EntranceSection delay={40 + i * 35}>{row}</EntranceSection> : row;
        }}
        ListEmptyComponent={<EmptyList title="No hay prendas con esa búsqueda." />}
      />
    </>
  );
}

// ---------- Nuevo pedido: the inventory opens where the orders were ----------

function ProductPicker({ searchRef }: { searchRef: React.RefObject<SearchInput | null> }) {
  const d = useDesk();
  const path = usePathname();
  const { state, storeConfig } = useAdmin();
  const { draft, setDraft } = useDraft();
  const collections = collectionNames(storeConfig);
  const { show } = useFeedback();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [size, setSize] = useState<Size>("M");
  const [quantity, setQuantity] = useState(1);
  const q = query.trim().toLowerCase();
  const products = mostStockFirst(state.products)
    .filter((p) => !q || `${p.name} ${p.code}`.toLowerCase().includes(q))
    .filter((p) => !category || matchesFilter(p, category as PickerFilter, collections));
  const reserved = (p: Product, s: Size) =>
    draft.items.filter((i) => i.productId === p.id && i.size === s).reduce((n, i) => n + i.quantity, 0);
  const total = draft.items.reduce((sum, item) => {
    const p = state.products.find((x) => x.id === item.productId);
    return sum + (p ? draftUnitPrice(state, draft, p) : 0) * item.quantity;
  }, 0);
  const count = draft.items.reduce((n, i) => n + i.quantity, 0);

  const expand = (p: Product) => {
    if (open === p.id) return setOpen(null);
    setOpen(p.id);
    setQuantity(1);
    setSize(SIZES.find((s) => s === "M" && p.stock[s] - reserved(p, s) > 0) ?? SIZES.find((s) => p.stock[s] - reserved(p, s) > 0) ?? "M");
  };
  const add = (p: Product) => {
    const remaining = p.stock[size] - reserved(p, size);
    if (quantity < 1 || quantity > remaining) {
      show({ title: "Revisa la cantidad", message: "No hay suficientes existencias para esa talla." });
      return;
    }
    setDraft((old) => ({
      ...old,
      items: [
        ...old.items.filter((i) => !(i.productId === p.id && i.size === size)),
        { productId: p.id, size, quantity: reserved(p, size) + quantity },
      ],
    }));
    setOpen(null);
  };

  return (
    <>
      <ListHeader title="Nuevo pedido" onBack={() => goHome("/")} extra={<PasteQuoteButton size={36} />} />
      <SearchBox inputRef={searchRef} value={query} onChange={setQuery} placeholder="Buscar por nombre o código" />
      <Pills>
        <Pill label="Todas" selected={!category} onPress={() => setCategory("")} />
        {PICKER_FILTERS.map((value) => (
          <Pill key={value} label={value} selected={category === value} onPress={() => setCategory(category === value ? "" : value)} />
        ))}
      </Pills>
      <ScrollView style={{ flex: 1 }}>
        {products.map((p) => {
          const inOrder = draft.items.filter((i) => i.productId === p.id).reduce((n, i) => n + i.quantity, 0);
          const expanded = open === p.id;
          const remaining = p.stock[size] - reserved(p, size);
          return (
            <View key={p.id} style={{ marginHorizontal: expanded ? 8 : 0, marginBottom: expanded ? 2 : 0, borderRadius: 16, backgroundColor: expanded ? d.selected : "transparent" }}>
              <Row
                label={`Elegir ${p.name}`}
                selected={false}
                onPress={() => expand(p)}
                avatar={
                  <Photo uri={p.images?.[0]} index={p.photos[0]} size={52} />
                }
                title={p.name}
                meta={inOrder ? `${inOrder} en el pedido` : undefined}
                subtitle={`${p.code} · ${unitsLeft(p)} disponibles`}
                trailing={money(draftUnitPrice(state, draft, p))}
              />
              {expanded && (
                <View style={{ paddingHorizontal: 16, paddingBottom: 14, paddingTop: 4, gap: 12 }}>
                  <View style={{ flexDirection: "row", gap: 8 }}>
                    {SIZES.map((s) => {
                      const available = p.stock[s] - reserved(p, s);
                      const chosen = size === s;
                      return (
                        <Pressable
                          key={s}
                          accessibilityRole="button"
                          accessibilityLabel={`Talla ${s}`}
                          accessibilityState={{ selected: chosen, disabled: available <= 0 }}
                          disabled={available <= 0}
                          onPress={() => { setSize(s); setQuantity(1); }}
                          style={{ flex: 1, height: 38, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: chosen ? d.strong : d.card, borderWidth: 1, borderColor: chosen ? d.strong : d.line, opacity: available <= 0 ? 0.35 : 1 }}
                        >
                          <T size={13} weight="700" color={chosen ? d.onStrong : d.ink}>{s}</T>
                        </Pressable>
                      );
                    })}
                  </View>
                  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                    <T size={12} color={d.muted}>{Math.max(remaining, 0)} disponibles en {size}</T>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 4, borderRadius: 10, backgroundColor: d.card, borderWidth: 1, borderColor: d.line, paddingHorizontal: 4 }}>
                      <IconTap label="Quitar una unidad" onPress={() => setQuantity((n) => Math.max(1, n - 1))}><Minus size={15} color={d.ink} /></IconTap>
                      <T size={14} weight="700" style={{ minWidth: 20, textAlign: "center" }}>{quantity}</T>
                      <IconTap label="Sumar una unidad" onPress={() => setQuantity((n) => Math.min(Math.max(1, remaining), n + 1))}><Plus size={15} color={d.ink} /></IconTap>
                    </View>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Añadir ${p.name} al pedido`}
                    disabled={remaining < 1}
                    onPress={() => add(p)}
                    style={({ pressed }) => ({ height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 8, backgroundColor: d.strong, opacity: remaining < 1 ? 0.4 : pressed ? 0.75 : 1 })}
                  >
                    <T size={13} weight="700" color={d.onStrong}>Añadir · {money(draftUnitPrice(state, draft, p) * quantity)}</T>
                  </Pressable>
                </View>
              )}
            </View>
          );
        })}
        {!products.length && <EmptyList title="Sin coincidencias." />}
      </ScrollView>
      {count > 0 && (
        <View style={{ padding: 12, borderTopWidth: 1, borderColor: d.line, backgroundColor: d.list }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Confirmar ${count} prendas por ${money(total)}`}
            onPress={() => { if (!path.startsWith("/nuevo/completar")) router.push("/nuevo/completar"); }}
            style={({ pressed }) => ({ height: 46, borderRadius: 23, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: d.strong, opacity: pressed ? 0.75 : 1 })}
          >
            <Check size={17} color={d.onStrong} />
            <T size={14} weight="700" color={d.onStrong}>Confirmar {count} {count === 1 ? "prenda" : "prendas"} · {money(total)}</T>
          </Pressable>
        </View>
      )}
    </>
  );
}

// ---------- Dashboard ----------

const monthName = (date: string) => {
  const name = new Date(`${date}T12:00:00`).toLocaleDateString("es-SV", { month: "long", year: "numeric" }).replace(" de ", " ");
  return name.charAt(0).toUpperCase() + name.slice(1);
};
const rangeText = (start: string, end: string) =>
  `${new Date(`${start}T12:00:00`).toLocaleDateString("es-SV", { day: "numeric", month: "short" })} – ${new Date(`${end}T12:00:00`).toLocaleDateString("es-SV", { day: "numeric", month: "short", year: "numeric" })}`;

/** Dashboard controls: weekly or monthly view. Months are defined by the
 * owner, each with its own first and last day. */
function DashboardList() {
  const d = useDesk();
  const mode = useDashboardMode();
  const week = useDashboardWeek();
  const months = useBusinessMonths();
  const selected = useSelectedMonth();
  const [editing, setEditing] = useState<BusinessMonth | null>(null);
  const active = months.find((m) => m.id === selected) ?? months[0];

  const startNew = () => {
    const latest = [...months].sort((a, b) => b.end.localeCompare(a.end))[0];
    const start = latest ? shiftDate(latest.end, 1) : `${localDate().slice(0, 7)}-01`;
    const end = shiftDate(start, 27);
    setEditing({ id: `mes-${Date.now()}`, name: monthName(shiftDate(start, 14)), start, end });
  };

  return (
    <>
      <ListHeader title="Dashboard" />
      <View style={{ flexDirection: "row", marginHorizontal: 14, marginBottom: 12, padding: 3, borderRadius: 12, backgroundColor: d.search }}>
        {(["week", "month"] as const).map((value) => {
          const on = mode === value;
          return (
            <Pressable
              key={value}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              onPress={() => dashboardMode.set(value)}
              style={{ flex: 1, height: 34, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: on ? d.card : "transparent", boxShadow: on ? "0px 1px 4px rgba(0,0,0,.10)" : undefined }}
            >
              <T size={13} weight={on ? "700" : "500"}>{value === "week" ? "Semanal" : "Mensual"}</T>
            </Pressable>
          );
        })}
      </View>

      {mode === "week" ? (
        <>
          <WeekStrip date={week} selected="" onChangeWeek={(next) => dashboardWeek.set(next)} />
          <View style={{ paddingHorizontal: 18, paddingTop: 10 }}>
            <Pressable accessibilityRole="button" onPress={() => dashboardWeek.set(localDate())}>
              <T size={13} weight="600" color={d.muted}>Ir a esta semana</T>
            </Pressable>
          </View>
        </>
      ) : (
        <ScrollView style={{ flex: 1 }}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 18, paddingBottom: 8 }}>
            <T size={12} weight="700" color={d.muted} style={{ letterSpacing: 0.6 }}>TUS MESES</T>
            <Pressable accessibilityRole="button" accessibilityLabel="Definir un mes" onPress={startNew} style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
              <Plus size={15} color={d.ink} />
              <T size={13} weight="700">Definir mes</T>
            </Pressable>
          </View>
          {editing && <MonthEditor value={editing} onChange={setEditing} onDone={() => setEditing(null)} />}
          {months.map((month) => {
            const on = active?.id === month.id;
            return (
              // The edit button sits beside the month's button, never inside it.
              <View key={month.id} style={{ flexDirection: "row", alignItems: "center", marginHorizontal: 8, marginBottom: 2, paddingRight: 12, borderRadius: 16, overflow: "hidden", backgroundColor: on ? d.selected : "transparent" }}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Ver ${month.name}`}
                  accessibilityState={{ selected: on }}
                  onPress={() => selectedMonth.set(month.id)}
                  style={(state) => ({ flex: 1, gap: 3, paddingHorizontal: 18, paddingVertical: 12, backgroundColor: !on && (state as { hovered?: boolean }).hovered ? d.hover : "transparent" })}
                >
                  <T size={15} weight="700">{month.name}</T>
                  <T size={12} color={d.muted}>{rangeText(month.start, month.end)} · {rangeDays(month.start, month.end).length} días</T>
                </Pressable>
                <IconTap label={`Editar ${month.name}`} onPress={() => setEditing(month)}><Pencil size={15} color={d.muted} /></IconTap>
              </View>
            );
          })}
          {!months.length && !editing && <EmptyList title="Aún no has definido meses. Elige su primer y último día con «Definir mes»." />}
        </ScrollView>
      )}
    </>
  );
}

/** Name, first day and last day of one business month. */
function MonthEditor({ value, onChange, onDone }: { value: BusinessMonth; onChange: (m: BusinessMonth) => void; onDone: () => void }) {
  const d = useDesk();
  const { show } = useFeedback();
  const exists = businessMonths.get().some((m) => m.id === value.id);
  const save = () => {
    if (!value.name.trim()) return show({ title: "Falta el nombre", message: "Escribe un nombre para el mes." });
    if (value.start > value.end) return show({ title: "Revisa las fechas", message: "El primer día debe ser antes del último." });
    const overlap = businessMonths.get().find((m) => m.id !== value.id && m.start <= value.end && value.start <= m.end);
    if (overlap) return show({ title: "Las fechas se cruzan", message: `Estos días ya forman parte de ${overlap.name}.` });
    saveBusinessMonth({ ...value, name: value.name.trim() });
    selectedMonth.set(value.id);
    onDone();
  };
  return (
    <View style={{ marginHorizontal: 14, marginBottom: 12, padding: 14, gap: 10, borderRadius: 14, backgroundColor: d.search }}>
      <View style={{ height: 40, borderRadius: 10, backgroundColor: d.card, borderWidth: 1, borderColor: d.line, justifyContent: "center", paddingHorizontal: 12 }}>
        <TextInput
          value={value.name}
          onChangeText={(name) => onChange({ ...value, name })}
          placeholder="Nombre del mes"
          placeholderTextColor={d.muted}
          accessibilityLabel="Nombre del mes"
          style={{ color: d.ink, fontFamily: "DM Sans", fontSize: 14, fontWeight: "600", outlineStyle: "none" } as object}
        />
      </View>
      <DateField label="Primer día" value={value.start} onChange={(start) => onChange({ ...value, start })} />
      <DateField label="Último día" value={value.end} onChange={(end) => onChange({ ...value, end })} />
      <T size={12} color={d.muted}>{value.start <= value.end ? `${rangeDays(value.start, value.end).length} días` : "El primer día debe ser antes del último"}</T>
      <View style={{ flexDirection: "row", gap: 8 }}>
        {exists && (
          <Pressable
            accessibilityRole="button"
            onPress={() => { deleteBusinessMonth(value.id); onDone(); }}
            style={{ height: 38, paddingHorizontal: 14, borderRadius: 19, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: d.line }}
          >
            <T size={13} weight="700">Eliminar</T>
          </Pressable>
        )}
        <View style={{ flex: 1 }} />
        <Pressable accessibilityRole="button" onPress={onDone} style={{ height: 38, paddingHorizontal: 14, borderRadius: 19, alignItems: "center", justifyContent: "center" }}>
          <T size={13} weight="600" color={d.muted}>Cancelar</T>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={save} style={{ height: 38, paddingHorizontal: 16, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: d.strong }}>
          <T size={13} weight="700" color={d.onStrong}>Guardar mes</T>
        </Pressable>
      </View>
    </View>
  );
}

/** Dashboard buttons open the list they summarize, for the same week. */
export function openWith(section: Section, filter: SalesFilter) {
  openSection(section, filter);
  goHome(homeOf(section));
}

// ---------- Perfil ----------

function ProfileList({ listRef }: { listRef: React.RefObject<ListApi> }) {
  const d = useDesk();
  const { state, remote, access } = useAdmin();
  const role = access?.session?.role;
  const rows: { title: string; icon: LucideIcon; href: Href; path: string; right?: string }[] = [
    { title: "Editar perfil", icon: Pencil, href: "/perfil/editar", path: "/perfil/editar" },
    { title: "Apariencia", icon: WandSparkles, href: "/perfil/apariencia", path: "/perfil/apariencia", right: state.theme },
    { title: "Equipo", icon: Users, href: "/equipo", path: "/equipo" },
    { title: "Copia de seguridad", icon: CloudDownload, href: "/respaldo", path: "/respaldo" },
    ...(remote ? [{ title: "Actividad", icon: History, href: "/actividad" as Href, path: "/actividad" }, { title: "Mi acceso", icon: LockKeyhole, href: "/perfil/acceso" as Href, path: "/perfil/acceso" }] : []),
    ...(remote ? [{ title: "Tienda", icon: Store, href: "/tienda" as Href, path: "/tienda" }] : []),
    ...(remote ? [{ title: "Descuentos", icon: TicketPercent, href: "/descuentos" as Href, path: "/descuentos", right: state.storeDiscount ? `${state.storeDiscount} %` : undefined }] : []),
    { title: "Ventas archivadas", icon: Archive, href: "/archivadas", path: "/archivadas", right: String(state.orders.filter((o) => o.archived).length) },
    { title: "Cambios", icon: Repeat, href: "/cambios" as Href, path: "/cambios", right: String(state.orders.filter((o) => o.exchangeOf && !o.archived).length) },
    { title: "Lista negra", icon: UserX, href: "/lista-negra", path: "/lista-negra", right: String((state.blacklist ?? []).length) },
  ];
  const { path, selected: active } = useListApi(listRef, rows);
  const initials = state.profile.name.trim().split(/\s+/).slice(0, 2).map((n) => n[0]).join("").toUpperCase();
  return (
    <>
      <ListHeader title="Perfil" />
      <View style={{ alignItems: "center", gap: 10, paddingVertical: 22 }}>
        {state.profile.photo ? (
          <ProfileImage size={96} />
        ) : (
          <View style={{ width: 96, height: 96, borderRadius: 48, backgroundColor: d.selected, alignItems: "center", justifyContent: "center" }}>
            <T size={30} weight="700">{initials}</T>
          </View>
        )}
        <View style={{ alignItems: "center", gap: 3 }}>
          <T size={18} weight="700">{state.profile.name || "Añade tu nombre"}</T>
          <T size={13} color={d.muted}>{!role || role === "propietario" ? "Propietario de HAKI" : access?.session?.name}</T>
        </View>
      </View>
      <RepairsNotice style={{ marginHorizontal: 16, marginBottom: 12 }} />
      <ScrollView style={{ flex: 1 }}>
        <Staggered>
          {rows.map((row, i) => (
            <Row
              key={row.title}
              label={row.title}
              selected={i === active}
              onPress={() => openDetail(path, row.href)}
              avatar={<RoundIcon icon={row.icon} bg={d.selected} color={d.ink} />}
              title={row.title}
              subtitle={row.right ?? ""}
            />
          ))}
        </Staggered>
      </ScrollView>
    </>
  );
}
