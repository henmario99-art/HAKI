import { MotionPressable as Pressable } from "./motion";
import { router, useLocalSearchParams } from "expo-router";
import {
  CircleCheck,
  Package,
  PackageX,
  ChevronDown,
  ChevronUp,
  Pencil,
  ShoppingBag,
  Trash2,
  Truck,
  Wallet,
} from "@/admin/icons";
import { memo, useState, type ReactNode } from "react";
import Svg, { Path } from "react-native-svg";
import { Platform, StyleSheet, View } from "react-native";
import { useSharedValue, type SharedValue } from "react-native-reanimated";
import { ExchangeButton, ExchangeInfo, OrderArchiveActions, OrderNotes, PackagePhoto, useStatusChange } from "./order-extras";
import {
  CARRIERS,
  collectible,
  localDate,
  money,
  nextStatus,
  ORDER_STATUSES,
  orderCommission,
  orderReceived,
  shownNumber,
  weekDates,
  type Carrier,
  type Order,
  type OrderStatus,
  garmentName,
} from "./model";
import { useDesktopWeb } from "./desktop/use-desktop";
import { weekStats } from "./desktop/week-stats";
import { useAdmin, usePalette } from "./store";
import { listRow, listRowStyle } from "./list-row";
import { SwipeStrip, useStripTap } from "./swipe-strip";
import { useDayState } from "./today";
import { AddButton, matchesSearch, useCalendarHeading } from "./week";
import { EntranceSection } from "./startup";
import {
  Card,
  Chip,
  Chips,
  Divider,
  Empty,
  IconButton,
  Photo,
  Screen,
  space,
  T,
  useFeedback,
  useTask,
  useProgressive,
  ENTRANCE_ROWS,
} from "./ui";

export const statusAppearance = {
  // Light sky blue, as the owner asked (13/11/2026).
  Tomado: { icon: ShoppingBag, bg: "#D9EEFB", color: "#2E7DB3" },
  Empacado: { icon: Package, bg: "#F8EFD9", color: "#896323" },
  // Soft warm grey (the tone the selected card used to show).
  "En camino": { icon: Truck, bg: "#E4E2DB", color: "#4D4C47" },
  Entregado: { icon: CircleCheck, bg: "#E7F2E9", color: "#3F7650" },
  // A quiet, faded red.
  "No retirado": { icon: ShoppingBag, bg: "#F6DFDC", color: "#A5423E" },
};
/** The status as a profile photo: a solid circle with a white icon, in
 * muted tones (Mario, 17/12: the strong ones were too loud; option B). */
const STATUS_VIVID: Record<keyof typeof statusAppearance, string> = {
  Tomado: "#7FA9CC",
  Empacado: "#C9A46A",
  "En camino": "#9A978F",
  Entregado: "#78A886",
  "No retirado": "#C98480",
};
/** The colour of an order's round icon, phone and computer alike. */
export function statusVivid(order: Order, collection = false) {
  return collection
    ? order.payment === "En caja"
      ? STATUS_VIVID.Entregado
      : STATUS_VIVID.Empacado
    : STATUS_VIVID[order.status];
}
/** A row laid out like a WhatsApp chat, as the garments of Inventario. */
const ROW = { height: 74, avatar: 51, edge: 18, gap: 11, right: 15 };
/** "2 prendas · Metrogalerías · Instagram": the channel without a colour of
 * its own (Mario, 17/12). */
/** Channel labels (Mario, 18/12: their colour back). */
const channelAppearance = {
  WhatsApp: { bg: "rgba(47,165,78,0.16)", ink: "#23803B", inkDark: "#5FCB7C" },
  Instagram: { bg: "rgba(214,51,108,0.16)", ink: "#B92558", inkDark: "#F07AA5" },
  Messenger: { bg: "rgba(47,123,234,0.16)", ink: "#2563C4", inkDark: "#7FAEF5" },
};

/** "En camino · Metrogalerías · [Instagram]": the state of the package
 * (Mario, 18/12) and the channel in its colour. */
export function OrderSubline({ order, size = 14, color }: { order: Order; size?: number; color: string }) {
  const { dark } = usePalette();
  const tag = order.channel ? channelAppearance[order.channel] : undefined;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6, minWidth: 0, flexShrink: 1 }}>
      <T size={size} color={color} lines={1} style={{ flexShrink: 1 }}>
        {`${order.exchangeOf ? "Cambio · " : ""}${order.status}${order.destination ? ` · ${order.destination}` : ""}${tag ? " ·" : ""}`}
      </T>
      {tag && (
        <View style={{ backgroundColor: tag.bg, borderRadius: 5, paddingHorizontal: 7 }}>
          <T size={size - 3} weight="600" color={dark ? tag.inkDark : tag.ink}>{order.channel}</T>
        </View>
      )}
    </View>
  );
}

const isWeb = Platform.OS === "web";
/** "No retirado", behind a row swiped to the left. */
const NOT_COLLECTED = {
  light: { fill: "#EFCFCB", ink: "#8E332F" },
  dark: { fill: "#46292A", ink: "#EDB9B4" },
};
/** A row of Ventas: swiped to the left it offers "No retirado", which is done
 * as soon as it is touched. */
const SwipeOrderRow = memo(function SwipeOrderRow({ order, open }: { order: Order; open: SharedValue<string> }) {
  const desktop = useDesktopWeb();
  const { dark } = usePalette();
  const { cancel } = useStatusChange(order);
  const look = dark ? NOT_COLLECTED.dark : NOT_COLLECTED.light;
  if (desktop) return <OrderRow order={order} />;
  return (
    <SwipeStrip
      id={order.id}
      open={open}
      enabled={!order.archived && order.status !== "No retirado"}
      label="No retirado"
      accessibilityLabel={`Marcar el pedido de ${order.customer} como no retirado`}
      icon={PackageX}
      fill={look.fill}
      ink={look.ink}
      onAction={cancel}
      style={listRowStyle}
    >
      <OrderRow order={order} inStrip />
    </SwipeStrip>
  );
});
/** Memoised: a row draws again only when its own order changes. */
const OrderRow = memo(function OrderRow({
  order,
  collection = false,
  inStrip = false,
}: {
  order: Order;
  collection?: boolean;
  /** Inside a strip that swipes: it opens nothing while that happens. */
  inStrip?: boolean;
}) {
  const c = usePalette();
  const tap = useStripTap();
  const { mutate } = useAdmin();
  const task = useTask();
  const status = statusAppearance[order.status];
  // One tap stops at Entregado: No retirado is only chosen in the order.
  const next = nextStatus(order.status);
  const paid = order.payment === "En caja";
  const Icon = collection
    ? order.payment === "En caja"
      ? CircleCheck
      : Wallet
    : status.icon;
  // Only the round icon keeps the status colour (Cobros: amber / green).
  const vivid = collection
    ? paid
      ? STATUS_VIVID.Entregado
      : STATUS_VIVID.Empacado
    : STATUS_VIVID[order.status];
  return (
    <View
      {...listRow}
      style={[inStrip ? null : listRowStyle, { height: ROW.height, backgroundColor: c.bg, flexDirection: "row", alignItems: "flex-start", paddingLeft: ROW.edge, gap: ROW.gap }]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          collection
            ? `${order.payment === "En caja" ? "Revertir cobro" : "Confirmar cobro"} de ${order.customer}`
            : next
              ? `Marcar pedido de ${order.customer} como ${next}`
              : `Pedido de ${order.customer}: ${order.status}`
        }
        disabled={task.busy || !!order.archived || (!collection && !next)}
        onPress={() =>
          tap(() =>
            void task.run(
              () =>
                collection
                  ? mutate({ type: "toggle-payment", id: order.id, at: localDate() })
                  : mutate({ type: "advance-status", id: order.id }),
              collection ? (paid ? "Cobro pendiente" : "Dinero recibido registrado") : undefined,
            ),
          )
        }
        style={{
          width: ROW.avatar,
          height: ROW.avatar,
          marginTop: 8.5,
          alignItems: "center",
          justifyContent: "center",
          borderRadius: ROW.avatar / 2,
          backgroundColor: vivid,
        }}
      >
        <Icon size={24} strokeWidth={1.9} color="#FFFFFF" />
      </Pressable>
      <Pressable
        row
        motionDisabled={isWeb}
        accessibilityRole="button"
        accessibilityLabel={`Detalle de ${order.customer}`}
        onPress={() => tap(() => router.push({ pathname: "/pedido/[id]", params: { id: order.id } }))}
        style={{
          flex: 1,
          alignSelf: "stretch",
          justifyContent: "center",
          gap: 6,
          marginRight: ROW.right,
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: c.line,
        }}
      >
        <View style={space.between}>
          <T weight="600" size={15} style={{ flex: 1 }} lines={1}>{order.customer}</T>
          <T size={13} weight="600">{money(order.total)}</T>
        </View>
        <View style={space.between}>
          {collection ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6, minWidth: 0, flexShrink: 1 }}>
              <T size={13} color={c.muted} lines={1} style={{ flexShrink: 1 }}>
                {`${order.carrier}${order.destination ? ` · ${order.destination}` : ""} ·`}
              </T>
              <View style={{ backgroundColor: paid ? "rgba(47,165,78,0.16)" : "rgba(217,150,26,0.16)", borderRadius: 5, paddingHorizontal: 7 }}>
                <T size={10} weight="600" color={paid ? (c.dark ? "#63CB85" : "#23803B") : c.dark ? "#E3B765" : "#896323"}>
                  {paid ? "Recibido" : "Pendiente"}
                </T>
              </View>
            </View>
          ) : (
            <OrderSubline order={order} size={13} color={c.muted} />
          )}
        </View>
      </Pressable>
    </View>
  );
});
/** "Resumen" filter: the same weekly figures the PC shows, as cards. */
function WeekSummary({ date, onPick }: { date: string; onPick: (status: string) => void }) {
  const c = usePalette();
  const { state } = useAdmin();
  const stats = weekStats(state, date);
  const days = weekDates(date);
  const range = `${Number(days[0].slice(-2))} – ${new Date(`${days[6]}T12:00:00`).toLocaleDateString("es-SV", { day: "numeric", month: "long" })}`;
  // Only what each card is and its total: no explanatory subtext.
  const cards: { label: string; value: string; pick?: string }[] = [
    { label: "Ventas", value: money(stats.sales) },
    { label: "A cobrar", value: money(stats.toCollect) },
    { label: "Pedidos", value: String(stats.orders), pick: "" },
    { label: "Prendas", value: String(stats.garments), pick: "" },
    { label: "Pendientes", value: String(stats.pending), pick: "Tomado" },
    { label: "No retirados", value: String(stats.notCollected), pick: "No retirado" },
  ];
  return (
    <EntranceSection delay={120} style={{ paddingHorizontal: 14, paddingTop: 4, gap: 12 }}>
      <View style={{ paddingHorizontal: 6, gap: 2 }}>
        <T size={22} weight="700" style={{ letterSpacing: -0.5 }}>Resumen de la semana</T>
        <T size={13} color={c.muted} style={{ textTransform: "capitalize" }}>{range}</T>
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
        {cards.map((card) => (
          <Pressable
            key={card.label}
            accessibilityRole={card.pick === undefined ? undefined : "button"}
            accessibilityLabel={`${card.label}: ${card.value}`}
            disabled={card.pick === undefined}
            onPress={() => card.pick !== undefined && onPick(card.pick)}
            style={{ width: "48.5%", padding: 14, gap: 5, borderRadius: 20, borderCurve: "continuous", backgroundColor: c.surface }}
          >
            <T size={12} weight="600" color={c.muted}>{card.label}</T>
            <T size={24} weight="700" style={{ fontVariant: ["tabular-nums"] }}>{card.value}</T>
          </Pressable>
        ))}
      </View>
    </EntranceSection>
  );
}

/** Memoised: opening or leaving the tab does not draw its content again. */
export const SalesScreen = memo(function SalesScreen() {
  const { state, startOrder } = useAdmin();
  // The week follows the new day after midnight unless another was chosen.
  // It opens on "Todos", the whole week, not today alone (Mario, 14/12).
  const [date, setDate] = useDayState();
  const [selected, setSelected] = useDayState("none");
  const [status, setStatus] = useState("");
  const days = weekDates(date);
  // Archived sales live in Perfil → Ventas archivadas.
  const summary = status === "Resumen";
  // The order whose red action shows: one at a time.
  const open = useSharedValue("");
  const { bar, heading, query } = useCalendarHeading({
    title: "Ventas",
    searchPlaceholder: "Buscar cliente o pedido",
    menu: {
      "Ir a hoy": () => {
        setDate(localDate());
        setSelected(localDate());
      },
      [summary ? "Ver pedidos" : "Ver resumen"]: () =>
        setStatus(summary ? "" : "Resumen"),
      "Ventas archivadas": () => router.push("/archivadas"),
    },
    date,
    selected,
    onSelect: setSelected,
    onChangeWeek: (d) => {
      setDate(d);
      setSelected("");
    },
  });
  // A search looks through every date.
  const searching = !!query.trim();
  const orders = state.orders.filter(
    (o) =>
      !o.archived &&
      (searching
        ? matchesSearch(query, o.customer, o.number, o.destination)
        : selected ? o.pickupDate === selected : days.includes(o.pickupDate)) &&
      (!status || o.status === status),
  );
  const shown = useProgressive(orders.length);
  return (
    <Screen
      black
      plain
      calendarHeader
      onUserScroll={() => open.set("")}
      floating={
        <AddButton
          label="Nuevo pedido"
          onPress={() => {
            startOrder(selected || undefined);
            router.push("/nuevo");
          }}
        />
      }
      bar={bar}
      headerChildren={heading}
    >
      <EntranceSection delay={170}>
        {/* "Todos" shows every order, as on the web. */}
        <Chips
          compact
          options={["Todos", "Resumen", ...ORDER_STATUSES]}
          labels={{ "No retirado": "No retiro" }}
          value={status || "Todos"}
          onChange={(value) => setStatus(value === "Todos" ? "" : value)}
        />
      </EntranceSection>
      {summary && <WeekSummary date={date} onPick={(next) => setStatus(next)} />}
      {!summary && orders.slice(0, shown).map((order, index) =>
        index < ENTRANCE_ROWS ? (
          <EntranceSection key={order.id} delay={300 + Math.min(index, 3) * 55}>
            <SwipeOrderRow order={order} open={open} />
          </EntranceSection>
        ) : (
          <SwipeOrderRow key={order.id} order={order} open={open} />
        ),
      )}
      {!summary && !orders.length && (
        <EntranceSection delay={300}>
          <Empty
            title={searching ? "Sin resultados" : "No hay pedidos"}
            subtitle={searching ? "Prueba con otro nombre o número." : "Prueba otra fecha o crea un nuevo pedido."}
          />
        </EntranceSection>
      )}
    </Screen>
  );
});

/** Perfil → Ventas archivadas: every archived sale, newest first. Tapping
 * one opens it to restore it or delete it for good. App and web. */
export function ArchivedSalesScreen() {
  const { state } = useAdmin();
  const orders = state.orders
    .filter((o) => o.archived)
    .sort((a, b) => b.createdDate.localeCompare(a.createdDate));
  return (
    <Screen title="Ventas archivadas" back>
      {orders.map((order) => (
        <OrderRow key={order.id} order={order} />
      ))}
      {!orders.length && (
        <Empty title="No hay ventas archivadas" subtitle="Las ventas que archives aparecerán aquí." />
      )}
    </Screen>
  );
}

/** Perfil → Cambios: every garment exchange made, newest first, with what
 * was charged in shipping. Tapping one opens it. App and web. */
export function ExchangesScreen() {
  const { state } = useAdmin();
  const c = usePalette();
  const orders = state.orders
    .filter((o) => o.exchangeOf && !o.archived)
    .sort((a, b) => b.createdDate.localeCompare(a.createdDate) || b.number.localeCompare(a.number));
  const shipping = orders.reduce((n, o) => n + (o.status === "No retirado" ? 0 : o.shipping), 0);
  const back = orders.reduce((n, o) => n + (o.returned ?? []).reduce((q, r) => q + r.quantity, 0), 0);
  return (
    <Screen title="Cambios" back>
      {orders.length > 0 && (
        <T size={13} color={c.muted} style={{ marginBottom: 8, paddingHorizontal: 16 }}>
          {`${orders.length} ${orders.length === 1 ? "cambio" : "cambios"} · ${back} ${back === 1 ? "prenda devuelta" : "prendas devueltas"} · ${money(shipping)} en envíos`}
        </T>
      )}
      {orders.map((order) => (
        <OrderRow key={order.id} order={order} />
      ))}
      {!orders.length && (
        <Empty title="No hay cambios" subtitle="Los cambios de prenda que registres aparecerán aquí." />
      )}
    </Screen>
  );
}

/** Memoised: opening or leaving the tab does not draw its content again. */
export const CollectionsScreen = memo(function CollectionsScreen() {
  const { state, startOrder } = useAdmin();
  const c = usePalette();
  const [date, setDate] = useDayState();
  const [selected, setSelected] = useState("");
  // Empty: every carrier.
  const [carrier, setCarrier] = useState<Carrier | "">("");
  const [received, setReceived] = useState(false);
  const [summary, setSummary] = useState(false);
  const days = weekDates(date);
  // Only orders already picked up (Entregado) and not cancelled.
  const { bar, heading, query } = useCalendarHeading({
    title: "Cobros",
    searchPlaceholder: "Buscar cliente o destino",
    menu: {
      "Ir a hoy": () => {
        setDate(localDate());
        setSelected(localDate());
      },
      [summary ? "Ocultar resumen" : "Ver resumen"]: () =>
        setSummary(!summary),
    },
    date,
    selected,
    onSelect: setSelected,
    onChangeWeek: (d) => {
      setDate(d);
      setSelected("");
    },
  });
  // A search looks through every date.
  const searching = !!query.trim();
  const week = state.orders.filter(
    (o) =>
      collectible(o) &&
      days.includes(o.pickupDate) &&
      (!carrier || o.carrier === carrier) &&
      o.payment === (received ? "En caja" : "Pendiente"),
  );
  const orders = searching
    ? state.orders.filter(
        (o) =>
          collectible(o) &&
          (!carrier || o.carrier === carrier) &&
          o.payment === (received ? "En caja" : "Pendiente") &&
          matchesSearch(query, o.customer, o.number, o.destination),
      )
    : week.filter((o) => !selected || o.pickupDate === selected);
  const shown = useProgressive(orders.length);
  const sum = week.reduce((n, o) => n + o.total, 0);
  return (
    <Screen
      black
      plain
      calendarHeader
      floating={
        <AddButton
          label="Nuevo pedido"
          onPress={() => {
            startOrder(selected || undefined);
            router.push("/nuevo");
          }}
        />
      }
      bar={bar}
      headerChildren={heading}
    >
      <EntranceSection delay={170}>
        <Chips
          compact
          options={["Pendientes", "Recibidos", ...CARRIERS]}
          value={[received ? "Recibidos" : "Pendientes", carrier]}
          onChange={(value) => {
            if (value === "Pendientes" || value === "Recibidos")
              setReceived(value === "Recibidos");
            else setCarrier(value === carrier ? "" : (value as Carrier));
          }}
        />
      </EntranceSection>
      {summary && (
      <View style={[space.pad, { paddingBottom: 12 }]}>
        <EntranceSection delay={235}>
          <Card
            style={{
              marginHorizontal: -6,
              padding: 14,
              flexDirection: "row",
              alignItems: "center",
            }}
          >
            <View style={{ flex: 1 }}>
              <T color={c.muted} size={12} weight="600">
                {received ? "Recibido esta semana" : "Total semanal"}
              </T>
              <T size={30} weight="700">
                {money(sum)}
              </T>
            </View>
            <View
              style={{
                width: 90,
                alignItems: "center",
                borderLeftWidth: 1,
                borderColor: c.line,
                gap: 4,
              }}
            >
              <T size={24} weight="700">
                {week.length}
              </T>
              <T size={12} color={c.muted}>
                Pedidos
              </T>
            </View>
          </Card>
        </EntranceSection>
      </View>
      )}
      <View>
        {orders.slice(0, shown).map((o, index) =>
          index < ENTRANCE_ROWS ? (
            <EntranceSection key={o.id} delay={300 + Math.min(index, 3) * 55}>
              <OrderRow order={o} collection />
            </EntranceSection>
          ) : (
            <OrderRow key={o.id} order={o} collection />
          ),
        )}
      </View>
      {!orders.length && (
        <EntranceSection delay={300}>
          <Empty
            title={
              received ? "No hay cobros recibidos" : "Sin cobros pendientes"
            }
            subtitle="Selecciona otro día o encomienda."
          />
        </EntranceSection>
      )}
    </Screen>
  );
});

export function OrderSummary({ order }: { order: Order }) {
  const c = usePalette();
  const { state } = useAdmin();
  const paper = c.dark ? "#1B1B1B" : "#FFFFFF";
  return (
    <View>
    <Card style={{ backgroundColor: paper, borderRadius: 0, padding: 16 }}>
      <T size={19} weight="700">
        Prendas
      </T>
      {order.items.map((i) => {
        const product = state.products.find((p) => p.id === i.productId);
        return (
          <View
            key={`${i.productId}:${i.size}`}
            style={[
              space.between,
              {
                backgroundColor: c.surface,
                borderRadius: 9,
                padding: 10,
                marginTop: 9,
                gap: 12,
              },
            ]}
          >
            <Photo
              uri={product?.images?.[0]}
              index={product?.photos[0]}
              size={44}
            />
            <View style={{ flex: 1 }}>
              <T size={13} weight="700">
                {garmentName(i.name)}
              </T>
              <T size={12} color={c.muted}>
                {i.size} × {i.quantity}
              </T>
            </View>
            <T weight="700">{money(i.unitPrice * i.quantity)}</T>
          </View>
        );
      })}
      <Divider />
      <T size={18} weight="700">
        Cliente y entrega
      </T>
      <View style={[space.between, { paddingVertical: 16 }]}>
        <T weight="600">{order.customer}</T>
        <T size={12} color={c.muted}>
          {order.channel}
        </T>
      </View>
      <View
        style={[
          space.between,
          { paddingVertical: 10, borderTopWidth: 1, borderColor: c.line },
        ]}
      >
        <T style={{ flex: 1 }}>{order.destination}</T>
        <T size={12} color={c.muted}>
          {order.carrier}
        </T>
      </View>
      <View style={[space.between, { paddingVertical: 14 }]}>
        <T color={c.muted} size={13}>
          Fecha de retiro
        </T>
        <T size={13}>
          {new Date(`${order.pickupDate}T12:00:00`).toLocaleDateString(
            "es-SV",
            { day: "numeric", month: "long" },
          )}
        </T>
      </View>
      {!!order.discountCode && (
        <View style={[space.between, { marginBottom: 8 }]}>
          <T color={c.muted} size={13}>Código de descuento</T>
          <T size={13}>{`${order.discountCode} · envío gratis`}</T>
        </View>
      )}
      <View style={[space.between, { marginBottom: 8 }]}>
        <T>Subtotal</T>
        <T weight="600">{money(order.subtotal)}</T>
      </View>
      <View style={space.between}>
        <T>{order.carrier === "C807" ? "Envío C807" : "Envío"}</T>
        <T weight="600">{money(order.shipping)}</T>
      </View>
      <Divider />
      <View style={space.between}>
        <T weight="700">TOTAL</T>
        <T size={25} weight="700">
          {money(order.total)}
        </T>
      </View>
      {order.carrier === "C807" && (
        <>
          <View style={[space.between, { marginTop: 8 }]}>
            <T>Comisión C807 (se resta)</T>
            <T weight="600">−{money(orderCommission(order))}</T>
          </View>
          <View style={[space.between, { marginTop: 8 }]}>
            <T weight="700">Recibes</T>
            <T weight="700">{money(orderReceived(order))}</T>
          </View>
        </>
      )}
    </Card>
    {/* Mario (18/12): its foot is torn, as a ticket's. */}
    <TornEdge color={paper} />
    </View>
  );
}

/** The torn foot of a ticket: small teeth of the paper's colour. */
function TornEdge({ color }: { color: string }) {
  const [width, setWidth] = useState(0);
  const tooth = 12;
  const deep = 7;
  const count = Math.max(1, Math.round(width / tooth));
  const step = width / count;
  let path = `M0 0 H${width} V0`;
  for (let i = count; i > 0; i--) path += ` L${(i - 0.5) * step} ${deep} L${(i - 1) * step} 0`;
  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ height: deep }}>
      {width > 0 && (
        <Svg width={width} height={deep}>
          <Path d={`${path} Z`} fill={color} />
        </Svg>
      )}
    </View>
  );
}

/** A card that opens when touched (Mario, 18/12): the order's status and its
 * notes start closed. */
function Fold({ title, value, children }: { title: string; value?: string; children: ReactNode }) {
  const c = usePalette();
  const [open, setOpen] = useState(false);
  const paper = c.dark ? "#1B1B1B" : "#FFFFFF";
  return (
    <View style={{ backgroundColor: paper, borderRadius: 16, borderCurve: "continuous", overflow: "hidden" }}>
      <Pressable
        calm
        accessibilityRole="button"
        accessibilityLabel={`${title}${value ? `: ${value}` : ""}`}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
        style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 54, paddingHorizontal: 16 }}
      >
        <T size={16} weight="700">{title}</T>
        <T size={14} color={c.muted} lines={1} style={{ flex: 1, textAlign: "right" }}>{value ?? ""}</T>
        {open ? <ChevronUp size={18} color={c.muted} /> : <ChevronDown size={18} color={c.muted} />}
      </Pressable>
      {open && <View style={{ paddingHorizontal: 16, paddingBottom: 16, gap: 10 }}>{children}</View>}
    </View>
  );
}
function OrderStatusChips({ order }: { order: Order }) {
  const c = usePalette();
  const { change } = useStatusChange(order);
  return (
    <>
      <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
        {(Object.keys(statusAppearance) as OrderStatus[]).map((status) => (
          <Chip key={status} label={status} selected={order.status === status} onPress={() => change(status)} />
        ))}
      </View>
      {order.status === "No retirado" && (
        <T size={12} color={c.muted}>
          Las prendas volvieron al inventario y el saldo no se cuenta.
        </T>
      )}
    </>
  );
}
export function OrderDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state, mutate } = useAdmin();
  const { show } = useFeedback();
  const task = useTask();
  const order = state.orders.find((o) => o.id === id);
  const c = usePalette();
  if (!order)
    return (
      <Screen title="Pedido" back>
        <Empty title="Pedido no encontrado" />
      </Screen>
    );
  const number = shownNumber(order);
  // Mario (18/12): archiving is a bin beside the pencil, and asks first.
  const archive = () =>
    show({
      title: "Archivar venta",
      message: `La venta de ${order.customer} sale de Ventas y sus prendas vuelven al inventario. Puedes restaurarla en Perfil, Ventas archivadas.`,
      actionTitle: "Archivar",
      action: () => void task.run(() => mutate({ type: "archive-order", id: order.id }), "Venta archivada"),
    });
  return (
    <Screen
      title={number || "Pedido"}
      back
      right={
        order.archived ? undefined : (
          <View style={{ flexDirection: "row", gap: 10 }}>
            <IconButton
              icon={Trash2}
              barSide="right"
              label={`Archivar la venta de ${order.customer}`}
              onPress={archive}
            />
            <IconButton
              icon={Pencil}
              barSide="right"
              label={`Editar el pedido de ${order.customer}`}
              onPress={() => router.push({ pathname: "/editar-pedido/[id]", params: { id: order.id } })}
            />
          </View>
        )
      }
    >
      <View style={[space.pad, { gap: 16 }]}>
        <View style={space.between}>
          <T size={17} weight="700">
            Detalle del pedido
          </T>
          <T size={11} color={c.muted}>
            {order.archived ? "Archivada" : ""}
          </T>
        </View>
        <OrderSummary order={order} />
        {!order.archived && (
          <Fold title="Estado del pedido" value={order.status}>
            <OrderStatusChips order={order} />
          </Fold>
        )}
        {(!order.archived || !!order.notes) && (
          <Fold title="Notas" value={order.notes?.trim() || "Sin notas"}>
            <OrderNotes key={order.id} order={order} bare />
          </Fold>
        )}
        <PackagePhoto order={order} />
        <ExchangeInfo order={order} />
        <ExchangeButton order={order} />
        {order.archived && <OrderArchiveActions order={order} />}
      </View>
    </Screen>
  );
}
