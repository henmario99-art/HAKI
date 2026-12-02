import { Image } from "expo-image";
import { Pressable, View } from "react-native";
import { money, SIZES, weekDates } from "../model";
import { useAdmin } from "../store";
import { EntranceSection, ScreenEntrance } from "../startup";
import { T } from "../ui";
import { DesktopDashboard } from "./dashboard";
import { inventoryFilter, LOW_STOCK, useActiveSection, useDashboardWeek, useDesk, useInventoryFilter, useListView, type SalesFilter, type Section } from "./desk";
import { openWith } from "./shell";
import { collectionStats, expenseStats, inventoryStats, weekStats } from "./week-stats";

/** The final frame of the launch animation: the mark fully open. */
const mark = require("../../../assets/admin/haki-mark.png");

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const weekRange = (days: string[]) =>
  `${Number(days[0].slice(-2))} – ${new Date(`${days[6]}T12:00:00`).toLocaleDateString("es-SV", { day: "numeric", month: "long" })}`;
const dayName = (day: string) =>
  new Date(`${day}T12:00:00`).toLocaleDateString("es-SV", { weekday: "long", day: "numeric", month: "long" });

/** Right pane with nothing open: a summary of what the list shows. Ventas
 * and the other sections: the week on screen; Cobros: what is left to
 * collect. Each figure is a button that opens the list behind it. */
export function DesktopHome() {
  const { state } = useAdmin();
  const dashboardWeek = useDashboardWeek();
  const view = useListView();
  const section = useActiveSection();
  if (section === "dashboard") return <DesktopDashboard />;
  // Follows the week (or day) chosen in the list beside it.
  const shown = view && view.section === section ? view : null;
  const week = shown?.week ?? dashboardWeek;
  const days = weekDates(week);
  if (section === "inventario") return <InventoryHome />;
  if (section === "gastos") return <ExpensesHome days={shown?.day ? [shown.day] : days} range={shown?.day ? dayName(shown.day) : weekRange(days)} />;
  if (section === "cobros") return <CollectionsHome days={shown?.day ? [shown.day] : days} range={shown?.day ? dayName(shown.day) : weekRange(days)} />;
  const stats = weekStats(state, week);
  const range = weekRange(days);
  // Only what each card is and its total: no explanatory subtext.
  const cards: { label: string; value: string; section: Section; filter: SalesFilter }[] = [
    { label: "Ventas", value: money(stats.sales), section: "ventas", filter: "" },
    { label: "A cobrar", value: money(stats.toCollect), section: "cobros", filter: "" },
    { label: "Pedidos", value: String(stats.orders), section: "ventas", filter: "" },
    { label: "Prendas", value: String(stats.garments), section: "ventas", filter: "" },
    { label: "Pendientes", value: String(stats.pending), section: "ventas", filter: "pendientes" },
    { label: "No retirados", value: String(stats.notCollected), section: "ventas", filter: "No retirado" },
  ];
  return <SummaryPane key={`${section}-${week}`} title="Resumen de la semana" range={range} cards={cards.map((c) => ({ ...c, onPress: () => openWith(c.section, c.filter) }))} />;
}

/** Inventario: every garment added up, low stock, and one card per size that
 * filters the list to that size. */
function InventoryHome() {
  const { state } = useAdmin();
  const { size, low } = useInventoryFilter();
  const stats = inventoryStats(state, LOW_STOCK);
  const cards = [
    { label: "Total de prendas", value: String(stats.total), active: !size && !low, onPress: () => inventoryFilter.set({ size: "", low: false }) },
    { label: "Pocas unidades", value: String(stats.low), active: low, onPress: () => inventoryFilter.set({ size, low: !low }) },
    ...SIZES.map((s) => ({ label: `Solo ${s}`, value: String(stats.bySize[s]), active: size === s, onPress: () => inventoryFilter.set({ low, size: size === s ? "" : s }) })),
  ];
  return <SummaryPane key="inventario" title="Resumen del inventario" range={stats.hidden ? plural(stats.hidden, "prenda oculta", "prendas ocultas") : "Existencias actuales"} cards={cards} />;
}

/** Cobros: packages and money still to collect, what is already in the
 * till, and the pending part of each carrier. */
function CollectionsHome({ days, range }: { days: string[]; range: string }) {
  const { state } = useAdmin();
  const stats = collectionStats(state, days);
  const cards = [
    { label: "Por cobrar", value: money(stats.toCollect) },
    { label: "Paquetes", value: String(stats.packages) },
    { label: "En caja", value: money(stats.inCash) },
    ...stats.byCarrier
      .filter((c) => c.packages > 0)
      .map((c) => ({ label: c.carrier, value: money(c.toCollect) })),
  ];
  return <SummaryPane key={`cobros-${days.join()}`} title="Resumen de cobros" range={range} cards={cards} />;
}

/** Gastos: the week's (or chosen day's) total, by category and method. */
function ExpensesHome({ days, range }: { days: string[]; range: string }) {
  const { state } = useAdmin();
  const stats = expenseStats(state, days);
  const cards = [
    { label: "Total gastado", value: money(stats.total) },
    ...stats.byCategory.map((g) => ({ label: g.name, value: money(g.amount) })),
    ...stats.byMethod.map((g) => ({ label: g.name, value: money(g.amount) })),
  ];
  return <SummaryPane key={`gastos-${days.join()}`} title="Resumen de gastos" range={range} cards={cards} />;
}

function SummaryPane({ title, range, cards }: { title: string; range: string; cards: { label: string; value: string; detail?: string; onPress?: () => void; active?: boolean }[] }) {
  const d = useDesk();
  return (
    // Same entrance as the app: the figures come in one after another.
    <ScreenEntrance focused>
    <View testID="desktop-home" style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 22, padding: 32, backgroundColor: d.pane }}>
      <View style={{ width: 84, height: 84, borderRadius: 24, borderCurve: "continuous", backgroundColor: "#000000", alignItems: "center", justifyContent: "center" }}>
        <Image source={mark} style={{ width: 36, height: 52 }} contentFit="contain" accessibilityLabel="HAKI" />
      </View>
      <View style={{ alignItems: "center", gap: 4 }}>
        <T size={26} weight="700" style={{ letterSpacing: -0.6 }}>{title}</T>
        <T size={13} color={d.muted} style={{ textTransform: "capitalize" }}>{range}</T>
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 12, maxWidth: 680 }}>
        {cards.map((card, index) => (
          <EntranceSection key={card.label} delay={60 + index * 45}>
          <Pressable
            testID={`week-card-${card.label}`}
            accessibilityRole={card.onPress ? "button" : undefined}
            accessibilityLabel={`${card.label}: ${card.value}`}
            disabled={!card.onPress}
            onPress={card.onPress}
            style={(state) => ({
              width: 210,
              gap: 6,
              padding: 16,
              borderRadius: 16,
              borderCurve: "continuous",
              backgroundColor: card.onPress && (state as { hovered?: boolean }).hovered ? d.hover : d.card,
              borderWidth: 1,
              borderColor: card.active ? d.ink : d.line,
              transform: [{ scale: state.pressed ? 0.97 : 1 }],
            })}
          >
            <T size={12} weight="600" color={d.muted}>{card.label}</T>
            <T size={26} weight="700" style={{ fontVariant: ["tabular-nums"] }}>{card.value}</T>
            {card.detail ? <T size={12} color={d.muted}>{card.detail}</T> : null}
          </Pressable>
          </EntranceSection>
        ))}
      </View>
    </View>
    </ScreenEntrance>
  );
}
