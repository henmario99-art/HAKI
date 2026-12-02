import { TrendingDown, TrendingUp } from "@/admin/icons";
import type { ReactNode } from "react";
import { ScrollView, View } from "react-native";
import { money, weekDates } from "../model";
import { statusAppearance } from "../sales";
import { useAdmin } from "../store";
import { Photo, T } from "../ui";
import { DayBars, Donut, Legend, RankBars } from "./charts";
import {
  useBusinessMonths,
  useDashboardMode,
  useDashboardWeek,
  useDesk,
  useSelectedMonth,
  type BusinessMonth,
} from "./desk";
import { change, periodStats, previousRange } from "./period-stats";

const UP = "#3F7650";
const DOWN = "#BD3935";

const shortDate = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString("es-SV", { day: "numeric", month: "short" });
const longDate = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString("es-SV", { day: "numeric", month: "long" });

/** The period on screen and the one it is compared with. In monthly mode a
 * month is whatever first and last day the owner chose for it. */
function usePeriod() {
  const mode = useDashboardMode();
  const week = useDashboardWeek();
  const months = useBusinessMonths();
  const monthId = useSelectedMonth();
  if (mode === "month") {
    const month = months.find((m) => m.id === monthId) ?? months[0];
    if (!month) return { mode, month: null as BusinessMonth | null, start: "", end: "", title: "Sin meses definidos", subtitle: "", compareTitle: "", previous: null };
    // Compare with the owner's previous month when there is one.
    const before = months.filter((m) => m.end < month.start).sort((a, b) => b.end.localeCompare(a.end))[0];
    const previous = before ? { start: before.start, end: before.end } : previousRange(month.start, month.end);
    return {
      mode,
      month,
      start: month.start,
      end: month.end,
      title: month.name,
      subtitle: `${longDate(month.start)} – ${longDate(month.end)}`,
      compareTitle: before ? `vs ${before.name}` : "vs periodo anterior",
      previous,
    };
  }
  const days = weekDates(week);
  return {
    mode,
    month: null as BusinessMonth | null,
    start: days[0],
    end: days[6],
    title: `Semana del ${Number(days[0].slice(-2))} al ${longDate(days[6])}`,
    subtitle: new Date(`${days[0]}T12:00:00`).toLocaleDateString("es-SV", { month: "long", year: "numeric" }),
    compareTitle: "vs semana anterior",
    previous: previousRange(days[0], days[6]),
  };
}

/** The full dashboard in the right pane: headline money, charts and rankings,
 * every figure compared with the previous period. */
export function DesktopDashboard() {
  const d = useDesk();
  const { state } = useAdmin();
  const period = usePeriod();
  if (!period.start || !period.previous)
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: d.pane, padding: 32 }}>
        <T size={22} weight="700">Define tu primer mes</T>
        <T size={14} color={d.muted} style={{ textAlign: "center", maxWidth: 380 }}>Elige el primer y el último día del mes en la columna de la izquierda.</T>
      </View>
    );
  const now = periodStats(state, period.start, period.end);
  const before = periodStats(state, period.previous.start, period.previous.end);
  const weekly = period.mode === "week";
  const dayLabel = (date: string) =>
    weekly
      ? new Date(`${date}T12:00:00`).toLocaleDateString("es-SV", { weekday: "short" }).replace(".", "")
      : String(Number(date.slice(-2)));
  const bars = now.byDay.map((day, i) => ({
    label: dayLabel(day.date),
    detail: new Date(`${day.date}T12:00:00`).toLocaleDateString("es-SV", { weekday: "long", day: "numeric", month: "short" }),
    value: day.net,
    compare: before.byDay[i]?.net,
  }));
  const best = now.byDay.reduce((top, day) => (day.net > top.net ? day : top), now.byDay[0]);
  const top = now.products[0];
  const topProduct = top ? state.products.find((p) => p.id === top.productId) : undefined;
  const collected = now.inCash + now.pending;
  const kpis: { label: string; value: string; now: number; before: number; invert?: boolean }[] = [
    { label: "Ventas netas", value: money(now.net), now: now.net, before: before.net },
    { label: "Ventas totales", value: money(now.gross), now: now.gross, before: before.gross },
    { label: "Gastos", value: money(now.expenses), now: now.expenses, before: before.expenses, invert: true },
    { label: "En caja", value: money(now.inCash), now: now.inCash, before: before.inCash },
    { label: "Pendiente de cobro", value: money(now.pending), now: now.pending, before: before.pending, invert: true },
    { label: "Pedidos", value: String(now.orders), now: now.orders, before: before.orders },
    { label: "Ticket promedio", value: money(now.averageTicket), now: now.averageTicket, before: before.averageTicket },
    { label: "Prendas vendidas", value: String(now.garments), now: now.garments, before: before.garments },
  ];

  return (
    <ScrollView testID="desktop-dashboard" style={{ flex: 1, backgroundColor: d.pane }} contentContainerStyle={{ padding: 28, gap: 18 }}>
      <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
        <View style={{ gap: 4 }}>
          <T size={12} weight="700" color={d.muted} style={{ letterSpacing: 1 }}>{weekly ? "DASHBOARD SEMANAL" : "DASHBOARD MENSUAL"}</T>
          <T size={28} weight="700" style={{ letterSpacing: -0.8, textTransform: weekly ? "none" : "capitalize" }}>{period.title}</T>
          <T size={13} color={d.muted} style={{ textTransform: "capitalize" }}>{period.subtitle} · {now.days.length} días</T>
        </View>
        <View style={{ paddingHorizontal: 12, height: 30, borderRadius: 15, justifyContent: "center", backgroundColor: d.card, borderWidth: 1, borderColor: d.line }}>
          <T size={12} weight="600" color={d.muted}>Comparado {period.compareTitle} ({shortDate(period.previous.start)} – {shortDate(period.previous.end)})</T>
        </View>
      </View>

      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
        <View testID="dashboard-left" style={{ flexGrow: 1, flexBasis: 280, minHeight: 348, padding: 24, borderRadius: 20, borderCurve: "continuous", backgroundColor: d.dark ? "#F3F5F3" : "#111211", justifyContent: "space-between", gap: 10 }}>
          <T size={12} weight="700" color={d.dark ? "#5B625D" : "#AEB5B0"} style={{ letterSpacing: 1 }}>TOTAL QUE QUEDA</T>
          <T size={48} weight="700" color={d.dark ? "#000000" : "#FFFFFF"} style={{ letterSpacing: -1.4, fontVariant: ["tabular-nums"] }}>{money(now.left)}</T>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <Delta value={change(now.left, before.left)} light={!d.dark} />
            <T size={12} color={d.dark ? "#5B625D" : "#AEB5B0"}>Prendas {money(now.net)} − C807 {money(now.commissions)} − gastos {money(now.expenses)}</T>
          </View>
          <View testID="dashboard-c807" style={{ gap: 4, paddingTop: 12, borderTopWidth: 1, borderColor: d.dark ? "#C9CEC9" : "#2A2D2B" }}>
            <View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 10 }}>
              <T size={12} weight="700" color={d.dark ? "#5B625D" : "#AEB5B0"} style={{ letterSpacing: 1 }}>COMISIONES C807</T>
              <T size={20} weight="700" color={d.dark ? "#000000" : "#FFFFFF"} style={{ fontVariant: ["tabular-nums"] }}>{money(now.commissions)}</T>
            </View>
            <T size={12} color={d.dark ? "#5B625D" : "#AEB5B0"}>
              4% del total (o $1 si es de $25 o menos) en pedidos C807 por cobrar · {now.c807Orders} {now.c807Orders === 1 ? "pedido" : "pedidos"} C807. Se resta de lo que recibes.
            </T>
          </View>
        </View>
        <View style={{ flexGrow: 3, flexBasis: 560, flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
        {kpis.map((kpi) => (
          <Card key={kpi.label} style={{ flexGrow: 1, flexBasis: "22%", minWidth: 128, minHeight: 168, padding: 16, justifyContent: "space-between" }}>
            <T size={11} weight="700" color={d.muted} style={{ letterSpacing: 0.6 }}>{kpi.label.toUpperCase()}</T>
            <T size={23} weight="700" lines={1} style={{ letterSpacing: -0.6, fontVariant: ["tabular-nums"] }}>{kpi.value}</T>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
              <Delta value={change(kpi.now, kpi.before)} invert={kpi.invert} />
              <T size={11} color={d.muted}>antes {kpi.label.includes("Pedidos") || kpi.label.includes("Prendas") ? kpi.before : money(kpi.before)}</T>
            </View>
          </Card>
        ))}
        </View>
      </View>

      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
        <Card title="Ventas netas por día" note={best && best.net ? `Mejor día: ${longDate(best.date)} · ${money(best.net)}` : undefined} style={{ flexGrow: 2, flexBasis: 460 }}>
          <DayBars data={bars} format={money} />
          <View style={{ flexDirection: "row", gap: 16 }}>
            <Key color={d.strong} label={weekly ? "Esta semana" : period.title} />
            <Key color={d.selected} label={period.compareTitle.replace(/^vs /, "")} />
          </View>
        </Card>
        <Card title="Cobro" note={collected ? `${Math.round((now.inCash / collected) * 100)}% ya en caja` : undefined} style={{ flexGrow: 1, flexBasis: 280 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 20, flexWrap: "wrap" }}>
            <Donut
              center={money(collected)}
              caption="Total del periodo"
              segments={[
                { label: "En caja", value: now.inCash, color: d.strong },
                { label: "Pendiente", value: now.pending, color: d.dark ? "#5B625D" : "#BCC4BF" },
              ]}
            />
            <Legend
              items={[
                { label: "En caja", value: money(now.inCash), color: d.strong },
                { label: "Pendiente", value: money(now.pending), color: d.dark ? "#5B625D" : "#BCC4BF" },
                { label: "Envíos cobrados", value: money(now.shipping), color: "transparent" },
              ]}
            />
          </View>
        </Card>
      </View>

      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
        <Card title="Prenda más vendida" style={{ flexGrow: 1, flexBasis: 300 }}>
          {top ? (
            <View style={{ flexDirection: "row", gap: 16, alignItems: "center" }}>
              <View style={{ width: 96, height: 104, borderRadius: 16, overflow: "hidden" }}>
                <Photo uri={topProduct?.images?.[0]} index={topProduct?.photos[0]} size={96} />
              </View>
              <View style={{ flex: 1, gap: 6 }}>
                <T size={20} weight="700" style={{ letterSpacing: -0.4 }}>{top.name}</T>
                <T size={13} color={d.muted}>{top.quantity} {top.quantity === 1 ? "unidad" : "unidades"} · {money(top.amount)}</T>
                <T size={12} color={d.muted}>{now.garments ? Math.round((top.quantity / now.garments) * 100) : 0}% de las prendas del periodo</T>
              </View>
            </View>
          ) : (
            <T size={13} color={d.muted}>Sin ventas en este periodo.</T>
          )}
          <View style={{ height: 1, backgroundColor: d.line }} />
          <RankBars
            empty="Sin prendas vendidas."
            rows={now.products.slice(0, 5).map((p) => ({ label: p.name, value: p.quantity, display: `${p.quantity}`, note: money(p.amount) }))}
          />
        </Card>
        <Card title="Pedidos por estado" style={{ flexGrow: 1, flexBasis: 300 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 20, flexWrap: "wrap" }}>
            <Donut
              center={String(now.orders)}
              caption={now.orders === 1 ? "pedido" : "pedidos"}
              segments={now.statuses.map((s) => ({ label: s.status, value: s.orders, color: statusAppearance[s.status].color }))}
            />
            <Legend items={now.statuses.map((s) => ({ label: s.status, value: String(s.orders), color: statusAppearance[s.status].color }))} />
          </View>
        </Card>
      </View>

      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
        <Card title="Canales" style={{ flexGrow: 1, flexBasis: 240 }}>
          <RankBars
            empty="Sin pedidos."
            rows={[...now.channels].sort((a, b) => b.amount - a.amount).filter((c) => c.orders).map((c) => ({ label: c.channel, value: c.amount, display: money(c.amount), note: `${c.orders} ${c.orders === 1 ? "pedido" : "pedidos"}` }))}
          />
        </Card>
        <Card title="Destinos más frecuentes" style={{ flexGrow: 1, flexBasis: 240 }}>
          <RankBars empty="Sin destinos." rows={now.destinations.slice(0, 5).map((p) => ({ label: p.name, value: p.orders, display: `${p.orders}` }))} />
        </Card>
        <Card title="Gastos por categoría" style={{ flexGrow: 1, flexBasis: 240 }}>
          <RankBars empty="Sin gastos en este periodo." rows={now.expenseCategories.map((e) => ({ label: e.category, value: e.amount, display: money(e.amount) }))} />
        </Card>
        <Card title="Stock bajo" note={now.lowStock.length ? `${now.lowStock.length} ${now.lowStock.length === 1 ? "prenda" : "prendas"}` : undefined} style={{ flexGrow: 1, flexBasis: 240 }}>
          {now.lowStock.length ? (
            now.lowStock.slice(0, 6).map((p) => (
              <View key={p.productId} style={{ flexDirection: "row", justifyContent: "space-between", gap: 10 }}>
                <T size={13} lines={1} style={{ flex: 1 }}>{p.name}</T>
                <T size={13} weight="700" color={p.stock === 0 ? DOWN : d.ink}>{p.stock === 0 ? "Agotada" : `${p.stock} ${p.stock === 1 ? "unidad" : "unidades"}`}</T>
              </View>
            ))
          ) : (
            <T size={13} color={d.muted}>Todas las prendas tienen más de 3 unidades.</T>
          )}
        </Card>
      </View>
    </ScrollView>
  );
}

function Card({ title, note, style, children }: { title?: string; note?: string; style?: object; children: ReactNode }) {
  const d = useDesk();
  return (
    <View style={[{ padding: 20, gap: 14, borderRadius: 20, borderCurve: "continuous", backgroundColor: d.card, borderWidth: 1, borderColor: d.line }, style]}>
      {title && (
        <View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
          <T size={15} weight="700">{title}</T>
          {note && <T size={12} color={d.muted}>{note}</T>}
        </View>
      )}
      {children}
    </View>
  );
}

/** Change against the previous period. For costs and money still owed, going
 * up is the bad direction, so the colour flips. */
function Delta({ value, invert = false, light = false }: { value: number | null; invert?: boolean; light?: boolean }) {
  const d = useDesk();
  if (value === null)
    return <T size={12} weight="700" color={light ? "#AEB5B0" : d.muted}>Nuevo</T>;
  const up = value > 0;
  const flat = Math.abs(value) < 0.005;
  const good = invert ? !up : up;
  const color = flat ? (light ? "#AEB5B0" : d.muted) : good ? (light ? "#8FD3A0" : UP) : light ? "#F2A29F" : DOWN;
  const Icon = up ? TrendingUp : TrendingDown;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
      {!flat && <Icon size={14} color={color} />}
      <T size={12} weight="700" color={color} style={{ fontVariant: ["tabular-nums"] }}>
        {flat ? "Sin cambio" : `${up ? "+" : ""}${Math.round(value * 100)}%`}
      </T>
    </View>
  );
}

function Key({ color, label }: { color: string; label: string }) {
  const d = useDesk();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
      <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: color }} />
      <T size={12} color={d.muted} style={{ textTransform: "capitalize" }}>{label}</T>
    </View>
  );
}
