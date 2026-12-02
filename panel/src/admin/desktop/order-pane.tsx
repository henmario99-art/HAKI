import { router, usePathname } from "expo-router";
import { Image } from "expo-image";
import { Check, Pencil, Trash2, X, type LucideIcon } from "@/admin/icons";
import type { ReactNode } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { dayOf, draftUnitPrice, localDate, money, nextStatus, ORDER_STATUSES, orderCommission, orderReceived, type Order } from "../model";
import { ExchangeButton, ExchangeInfo, OrderArchiveActions, PackagePhoto, useStatusChange } from "../order-extras";
import { useAdmin, useDraft } from "../store";
import { Photo, T, useTask } from "../ui";
import { goHome, homeForPath, useDesk } from "./desk";

const mark = require("../../../assets/admin/haki-mark.png");

const longDate = (date: string) =>
  new Date(`${date}T12:00:00`).toLocaleDateString("es-SV", { weekday: "long", day: "numeric", month: "long" });

/** An order shown as a printed ticket, with the next actions at the bottom. */
export function DesktopOrderPane({ order }: { order: Order }) {
  const d = useDesk();
  const path = usePathname();
  const { mutate, state } = useAdmin();
  const task = useTask();
  const status = useStatusChange(order);
  // "Pasar a …" stops at Entregado; No retirado is chosen (and confirmed) apart.
  const next = nextStatus(order.status);
  const paid = order.payment === "En caja";
  const qty = order.items.reduce((n, i) => n + i.quantity, 0);
  return (
    <View testID="desktop-order" style={{ flex: 1, backgroundColor: d.pane }}>
      {/* No chat-style header: just the ticket, and a quiet close button. */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Cerrar"
        onPress={() => goHome(homeForPath(path))}
        style={({ pressed }) => ({ position: "absolute", top: 14, right: 16, zIndex: 2, width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.6 : 1 })}
      >
        <X size={19} color={d.muted} />
      </Pressable>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingVertical: 28, paddingHorizontal: 24 }}>
        <Ticket>
          {!order.archived && (
            <Pressable
              testID="edit-order"
              accessibilityRole="button"
              accessibilityLabel={`Editar ${order.number}`}
              onPress={() => router.push({ pathname: "/editar-pedido/[id]", params: { id: order.id } })}
              style={({ hovered }: { hovered?: boolean }) => ({ position: "absolute", top: 14, right: 14, zIndex: 1, width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center", backgroundColor: hovered ? d.line : "transparent" })}
            >
              <Pencil size={17} color={d.muted} />
            </Pressable>
          )}
          <TicketHead number={order.number} date={longDate(order.createdDate)} />
          <Dashed />
          <Field label="Cliente" value={order.customer} />
          <Field label="Canal" value={order.channel} />
          <Field label="Destino" value={order.destination} />
          <Field label="Encomienda" value={order.carrier} />
          <Field label="Retiro" value={longDate(order.pickupDate)} />
          <Dashed />
          <T size={11} weight="700" color={d.muted} style={{ letterSpacing: 1 }}>PRENDAS · {qty}</T>
          {order.items.map((item) => {
            const product = state.products.find((p) => p.id === item.productId);
            return (
              <View key={`${item.productId}:${item.size}`} style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
                <Photo uri={product?.images?.[0]} index={product?.photos[0]} size={44} />
                <View style={{ flex: 1 }}>
                  <T size={14} weight="700">{item.name}</T>
                  <T size={12} color={d.muted}>{item.code} · Talla {item.size} × {item.quantity}</T>
                </View>
                <T size={14} weight="600" style={{ fontVariant: ["tabular-nums"] }}>{money(item.unitPrice * item.quantity)}</T>
              </View>
            );
          })}
          <Dashed />
          {!!order.discountCode && (
            <Field label="Código de descuento" value={`${order.discountCode} · envío gratis`} />
          )}
          <Field label="Subtotal" value={money(order.subtotal)} numeric />
          <Field label={order.carrier === "C807" ? "Envío C807" : "Envío"} value={money(order.shipping)} numeric />
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", paddingTop: 4 }}>
            <T size={15} weight="700">TOTAL</T>
            <T size={24} weight="700" style={{ fontVariant: ["tabular-nums"] }}>{money(order.total)}</T>
          </View>
          {order.carrier === "C807" && <Field label="Comisión C807 (se resta)" value={`−${money(orderCommission(order))}`} numeric />}
          {order.carrier === "C807" && <Field label="Recibes" value={money(orderReceived(order))} numeric strong />}
          <Dashed />
          <Field label="Estado" value={order.status} strong />
          <Field
            label="Cobro"
            value={paid ? `En caja${order.receivedAt ? ` · ${new Date(`${dayOf(order.receivedAt)}T12:00:00`).toLocaleDateString("es-SV", { day: "numeric", month: "long" })}` : ""}` : "Pendiente"}
            strong
          />
        </Ticket>
        {/* The package photo and archiving. */}
        <View style={{ width: "100%", maxWidth: 460, alignSelf: "center", gap: 16, marginTop: 16, paddingHorizontal: 24, paddingVertical: 22, borderRadius: 18, borderCurve: "continuous", backgroundColor: d.card, borderWidth: 1, borderColor: d.line }}>
          <PackagePhoto order={order} />
          <ExchangeInfo order={order} />
          <ExchangeButton order={order} />
          <OrderArchiveActions order={order} />
        </View>
      </ScrollView>
      {!order.archived && (
      <ActionBar>
        {ORDER_STATUSES.map((value) => (
          <StatusPill
            key={value}
            label={value}
            selected={order.status === value}
            onPress={() => status.change(value, `Pedido ${value.toLowerCase()}`)}
          />
        ))}
        <View style={{ flex: 1 }} />
        {/* A "No retirado" order has no balance: no collection to confirm. */}
        {order.status !== "No retirado" && (
          <Action
            label={paid ? "Revertir cobro" : "Confirmar cobro"}
            onPress={() =>
              void task.run(
                () => mutate({ type: "toggle-payment", id: order.id, at: localDate() }),
                paid ? "Cobro pendiente" : "Dinero en caja",
              )
            }
          />
        )}
        {next && (
          <Action
            strong
            label={`Pasar a ${next}`}
            onPress={() => void task.run(() => mutate({ type: "advance-status", id: order.id }), `Pedido ${next.toLowerCase()}`)}
          />
        )}
      </ActionBar>
      )}
    </View>
  );
}

/** "Nuevo pedido" in the right pane: the garments chosen on the left, as a
 * ticket in progress, until it is confirmed. */
export function DesktopDraftPane() {
  const d = useDesk();
  const { state } = useAdmin();
  const { draft, setDraft } = useDraft();
  const lines = draft.items.map((item) => {
    const product = state.products.find((p) => p.id === item.productId);
    return { ...item, name: product?.name ?? "Prenda", code: product?.code ?? "", price: product ? draftUnitPrice(state, draft, product) : 0 };
  });
  const total = lines.reduce((n, l) => n + l.price * l.quantity, 0);
  const count = lines.reduce((n, l) => n + l.quantity, 0);
  return (
    <View testID="desktop-draft" style={{ flex: 1, backgroundColor: d.pane }}>
      <PaneBar title="Nuevo pedido" subtitle={count ? `${count} ${count === 1 ? "prenda" : "prendas"}` : "Elige prendas a la izquierda"} onClose={() => goHome("/")} />
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingVertical: 28, paddingHorizontal: 24 }}>
        <Ticket>
          <TicketHead number="Pedido en curso" date={longDate(localDate())} />
          <Dashed />
          {lines.map((line) => (
            <View key={`${line.productId}:${line.size}`} style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
              <View style={{ flex: 1 }}>
                <T size={14} weight="700">{line.name}</T>
                <T size={12} color={d.muted}>{line.code} · Talla {line.size} × {line.quantity}</T>
              </View>
              <T size={14} weight="600" style={{ fontVariant: ["tabular-nums"] }}>{money(line.price * line.quantity)}</T>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Quitar ${line.name} talla ${line.size}`}
                onPress={() => setDraft((old) => ({ ...old, items: old.items.filter((i) => !(i.productId === line.productId && i.size === line.size)) }))}
                style={({ pressed }) => ({ width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.6 : 1 })}
              >
                <Trash2 size={16} color={d.muted} />
              </Pressable>
            </View>
          ))}
          {!lines.length && <T size={13} color={d.muted} style={{ textAlign: "center", paddingVertical: 12 }}>Aún no hay prendas.</T>}
          <Dashed />
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" }}>
            <T size={15} weight="700">SUBTOTAL</T>
            <T size={24} weight="700" style={{ fontVariant: ["tabular-nums"] }}>{money(total)}</T>
          </View>
        </Ticket>
      </ScrollView>
      {count > 0 && (
        <ActionBar>
          <View style={{ flex: 1 }} />
          <Action strong label="Completar datos" icon={Check} onPress={() => router.push("/nuevo/completar")} />
        </ActionBar>
      )}
    </View>
  );
}

function PaneBar({ title, subtitle, onClose }: { title: string; subtitle?: string; onClose: () => void }) {
  const d = useDesk();
  return (
    <View style={{ height: 62, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 18, backgroundColor: d.rail, borderBottomWidth: 1, borderColor: d.line }}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T size={16} weight="700" lines={1}>{title}</T>
        {subtitle && <T size={12} color={d.muted} lines={1}>{subtitle}</T>}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Cerrar"
        onPress={onClose}
        style={({ pressed }) => ({ width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.6 : 1 })}
      >
        <X size={19} color={d.ink} />
      </Pressable>
    </View>
  );
}

/** A receipt-like card: narrow, centered, with dashed separators. */
function Ticket({ children }: { children: ReactNode }) {
  const d = useDesk();
  return (
    <View
      testID="order-ticket"
      style={{ width: "100%", maxWidth: 460, alignSelf: "center", gap: 10, paddingHorizontal: 24, paddingVertical: 22, borderRadius: 18, borderCurve: "continuous", backgroundColor: d.card, borderWidth: 1, borderColor: d.line, boxShadow: "0px 8px 28px rgba(0,0,0,.08)" }}
    >
      {children}
    </View>
  );
}

function TicketHead({ number, date }: { number: string; date: string }) {
  const d = useDesk();
  return (
    <View style={{ alignItems: "center", gap: 6 }}>
      <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: "#000000", alignItems: "center", justifyContent: "center" }}>
        <Image source={mark} style={{ width: 15, height: 22 }} contentFit="contain" accessibilityLabel="HAKI" />
      </View>
      <T size={18} weight="700" style={{ letterSpacing: 0.5 }}>{number}</T>
      <T size={12} color={d.muted} style={{ textTransform: "capitalize" }}>{date}</T>
    </View>
  );
}

function Dashed() {
  const d = useDesk();
  return <View style={{ borderTopWidth: 1, borderStyle: "dashed", borderColor: d.line, marginVertical: 4 }} />;
}

function Field({ label, value, numeric = false, strong = false }: { label: string; value: string; numeric?: boolean; strong?: boolean }) {
  const d = useDesk();
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 16 }}>
      <T size={13} color={d.muted}>{label}</T>
      <T size={13} weight={strong ? "700" : "600"} style={{ flexShrink: 1, textAlign: "right", textTransform: label === "Retiro" ? "capitalize" : "none", fontVariant: numeric ? ["tabular-nums"] : undefined }}>{value}</T>
    </View>
  );
}

function ActionBar({ children }: { children: ReactNode }) {
  const d = useDesk();
  return (
    <View style={{ paddingVertical: 12, paddingHorizontal: 18, borderTopWidth: 1, borderColor: d.line, backgroundColor: d.rail }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>{children}</View>
    </View>
  );
}

function StatusPill({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const d = useDesk();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Estado ${label}`}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={(state) => ({
        paddingHorizontal: 12,
        height: 32,
        borderRadius: 16,
        justifyContent: "center",
        borderWidth: 1,
        borderColor: selected ? d.strong : d.line,
        backgroundColor: selected ? d.strong : (state as { hovered?: boolean }).hovered ? d.hover : d.card,
      })}
    >
      <T size={12} weight={selected ? "700" : "500"} color={selected ? d.onStrong : d.ink}>{label === "No retirado" ? "No retiro" : label}</T>
    </Pressable>
  );
}

function Action({ label, onPress, strong = false, icon: Icon }: { label: string; onPress: () => void; strong?: boolean; icon?: LucideIcon }) {
  const d = useDesk();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({
        paddingHorizontal: 16,
        height: 38,
        borderRadius: 19,
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        backgroundColor: strong ? d.strong : d.card,
        borderWidth: strong ? 0 : 1,
        borderColor: d.line,
        opacity: pressed ? 0.75 : 1,
      })}
    >
      {Icon && <Icon size={16} color={strong ? d.onStrong : d.ink} />}
      <T size={13} weight="700" color={strong ? d.onStrong : d.ink}>{label}</T>
    </Pressable>
  );
}
