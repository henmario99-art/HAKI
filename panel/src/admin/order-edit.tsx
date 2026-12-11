import { MotionPressable as Pressable } from "./motion";
import { router, useLocalSearchParams } from "expo-router";
import { Check, Minus, Plus, Trash2 } from "@/admin/icons";
import { useState } from "react";
import { ScrollView, View } from "react-native";
import {
  C807_BASE,
  CARRIERS,
  draftFromOrder,
  money,
  salePrice,
  priceOrderEdit,
  SIZES,
  type Carrier,
  type Channel,
  type Draft,
  type Order,
  type Product,
  type Size,
  garmentName,
} from "./model";
import { DestinationField } from "./destination-field";
import { useDesktopWeb } from "./desktop/use-desktop";
import { EditOrderForm } from "./order-form";
import { useAdmin, usePalette } from "./store";
import { Button, Chips, DateField, Empty, Field, IconButton, Photo, Screen, SearchField, Select, Sheet, space, T, useTask } from "./ui";

/** Edits a saved order: customer, delivery, garments and shipping. The phone
 * has the form of a new order (order-form.tsx), with its payment and photo. */
export function EditOrderScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state } = useAdmin();
  const desktop = useDesktopWeb();
  const order = state.orders.find((o) => o.id === id);
  if (!order || order.archived)
    return (
      <Screen title="Editar pedido" back>
        <Empty title={order ? "Restaura el pedido para editarlo" : "Pedido no encontrado"} />
      </Screen>
    );
  // Keyed by id: opening another order starts from its own data.
  return desktop ? (
    <DesktopEditOrder key={order.id} order={order} />
  ) : (
    <EditOrderForm key={order.id} order={order} />
  );
}

function DesktopEditOrder({ order }: { order: Order }) {
  const { state, mutate } = useAdmin();
  const c = usePalette();
  const task = useTask();
  const [draft, setDraft] = useState<Draft>(() => draftFromOrder(order));
  const [adding, setAdding] = useState(false);
  const update = (field: Partial<Draft>) => setDraft((old) => ({ ...old, ...field }));
  let priced: ReturnType<typeof priceOrderEdit> | undefined;
  let problem = "";
  try {
    priced = priceOrderEdit(state, order, draft);
  } catch (error) {
    problem = (error as Error).message;
  }
  // What a line costs: the price it was sold at, or today's for a new one.
  const lineInfo = (productId: string, size: Size) => {
    const kept = order.items.find((i) => i.productId === productId && i.size === size);
    const product = state.products.find((p) => p.id === productId);
    return { name: kept?.name ?? product?.name ?? productId, unitPrice: kept?.unitPrice ?? (product ? salePrice(state, product) : 0) };
  };
  const setQuantity = (productId: string, size: Size, quantity: number) =>
    setDraft((old) => ({
      ...old,
      items:
        quantity < 1
          ? old.items.filter((i) => !(i.productId === productId && i.size === size))
          : old.items.map((i) => (i.productId === productId && i.size === size ? { ...i, quantity } : i)),
    }));
  const save = () =>
    void task.run(async () => {
      await mutate({ type: "edit-order", id: order.id, draft });
      router.back();
    }, "Pedido actualizado");
  return (
    <Screen
      title={`Editar ${order.number}`}
      back
      footer={
        <Button title={priced ? `Guardar ${money(priced.total)}` : "Guardar"} icon={Check} busy={task.busy} onPress={save} />
      }
    >
      <View style={[space.pad, { gap: 12, paddingTop: 8 }]}>
        <Field
          inset
          label="Nombre"
          value={draft.customer}
          onChangeText={(v) => update({ customer: v })}
          autoCapitalize="words"
        />
        <Select
          label="Origen"
          value={draft.channel}
          options={["WhatsApp", "Instagram", "Messenger"]}
          onChange={(v) => update({ channel: v as Channel })}
        />
        <View style={space.between}>
          <T size={20} weight="700">Prendas</T>
          <IconButton icon={Plus} size={32} label="Añadir prenda" onPress={() => setAdding(true)} />
        </View>
        {draft.items.map((item) => {
          const info = lineInfo(item.productId, item.size);
          return (
            <View
              key={`${item.productId}:${item.size}`}
              style={[space.row, { backgroundColor: c.field, borderRadius: 10, paddingLeft: 12, gap: 6, minHeight: 48 }]}
            >
              <View style={{ flex: 1 }}>
                <T size={12} weight="700" lines={1}>{garmentName(info.name)}</T>
                <T size={11} color={c.muted}>Talla {item.size} · {money(info.unitPrice * item.quantity)}</T>
              </View>
              <IconButton
                size={32}
                icon={item.quantity > 1 ? Minus : Trash2}
                motionDisabled
                label={item.quantity > 1 ? `Quitar una ${info.name}` : `Quitar ${info.name} talla ${item.size}`}
                onPress={() => setQuantity(item.productId, item.size, item.quantity - 1)}
              />
              <T size={13} weight="700" style={{ minWidth: 18, textAlign: "center" }}>{item.quantity}</T>
              <IconButton
                size={32}
                icon={Plus}
                motionDisabled
                label={`Añadir una ${info.name}`}
                onPress={() => setQuantity(item.productId, item.size, item.quantity + 1)}
              />
            </View>
          );
        })}
        {!draft.items.length && <Button secondary title="Añadir prenda" onPress={() => setAdding(true)} />}
        <T size={20} weight="700" style={{ marginTop: 4 }}>Entrega</T>
        <DestinationField carrier={draft.carrier} value={draft.destination} onChangeText={(v) => update({ destination: v })} />
        <View style={{ flexDirection: "row", gap: 10, alignItems: "stretch" }}>
          <DateField value={draft.pickupDate} onChange={(v) => update({ pickupDate: v })} />
          <Field
            inset
            grow
            label={draft.carrier === "C807" ? "Envío C807" : "Envío cobrado"}
            value={draft.shipping}
            onChangeText={(v) => update({ shipping: v })}
            keyboardType="decimal-pad"
            inputMode="decimal"
          />
        </View>
        <Select
          label="Encomienda"
          value={draft.carrier}
          options={[...CARRIERS]}
          // C807 starts at its usual $4.50 shipping, which stays editable.
          onChange={(v) => update(v === "C807" && draft.carrier !== "C807" ? { carrier: v as Carrier, shipping: (C807_BASE / 100).toFixed(2) } : { carrier: v as Carrier })}
        />
        <Field
          inset
          label="Notas"
          value={draft.notes ?? ""}
          onChangeText={(v) => update({ notes: v })}
          multiline
        />
        <View style={{ gap: 6, paddingTop: 4 }}>
          <View style={space.between}>
            <T color={c.muted}>Subtotal</T>
            <T>{priced ? money(priced.subtotal) : "—"}</T>
          </View>
          <View style={space.between}>
            <T color={c.muted}>Envío</T>
            <T>{priced ? money(priced.shipping) : "—"}</T>
          </View>
          {draft.carrier === "C807" && !!priced && (
            <View style={space.between}>
              <T color={c.muted}>Comisión C807 (se resta)</T>
              <T>−{money(priced.commission)}</T>
            </View>
          )}
          <View style={space.between}>
            <T weight="700">Total</T>
            <T weight="700">{priced ? money(priced.total) : "—"}</T>
          </View>
          {draft.carrier === "C807" && !!priced && (
            <View style={space.between}>
              <T color={c.muted}>Recibes</T>
              <T weight="700">{money(priced.total - priced.commission)}</T>
            </View>
          )}
          {!!problem && <T size={12} color={c.muted}>{problem}</T>}
        </View>
      </View>
      <AddGarmentSheet
        visible={adding}
        order={order}
        draft={draft}
        onClose={() => setAdding(false)}
        onAdd={(productId, size) => {
          const line = draft.items.find((i) => i.productId === productId && i.size === size);
          if (line) setQuantity(productId, size, line.quantity + 1);
          else update({ items: [...draft.items, { productId, size, quantity: 1 }] });
          setAdding(false);
        }}
      />
    </Screen>
  );
}

/** Picks a garment and size. Units already in this order count as available. */
function AddGarmentSheet({ visible, order, draft, onClose, onAdd }: {
  visible: boolean;
  order: Order;
  draft: Draft;
  onClose: () => void;
  onAdd: (productId: string, size: Size) => void;
}) {
  const { state } = useAdmin();
  const c = usePalette();
  const [search, setSearch] = useState("");
  const [product, setProduct] = useState<Product | null>(null);
  const counted = order.status !== "No retirado"; // its garments are out of stock
  const available = (p: Product, s: Size) => {
    const own = counted ? order.items.filter((i) => i.productId === p.id && i.size === s).reduce((n, i) => n + i.quantity, 0) : 0;
    const used = draft.items.filter((i) => i.productId === p.id && i.size === s).reduce((n, i) => n + i.quantity, 0);
    return p.stock[s] + own - used;
  };
  const products = state.products.filter((p) => `${p.name} ${p.code}`.toLowerCase().includes(search.toLowerCase()));
  const close = () => {
    setProduct(null);
    onClose();
  };
  return (
    <Sheet visible={visible} title={product ? product.name : "Añadir prenda"} onClose={close}>
      {product ? (
        <View style={{ gap: 12 }}>
          <T size={12} color={c.muted}>{product.code} · {money(salePrice(state, product))}</T>
          <Chips
            options={SIZES.filter((s) => available(product, s) > 0)}
            labels={Object.fromEntries(SIZES.map((s) => [s, `${s} · ${available(product, s)}`]))}
            value=""
            onChange={(s) => {
              setProduct(null);
              onAdd(product.id, s as Size);
            }}
          />
          {SIZES.every((s) => available(product, s) < 1) && <T color={c.muted}>Sin existencias.</T>}
          <Button secondary title="Otra prenda" onPress={() => setProduct(null)} />
        </View>
      ) : (
        <View style={{ gap: 8 }}>
          <SearchField value={search} onChangeText={setSearch} placeholder="Buscar prenda" />
          <ScrollView style={{ maxHeight: 380 }} keyboardShouldPersistTaps="handled">
            {products.slice(0, 40).map((p) => (
              <Pressable
                key={p.id}
                accessibilityRole="button"
                accessibilityLabel={`Elegir ${p.name}`}
                onPress={() => setProduct(p)}
                style={[space.row, { minHeight: 52, gap: 12, paddingVertical: 4 }]}
              >
                <Photo uri={p.images?.[0]} index={p.photos[0]} size={38} />
                <View style={{ flex: 1 }}>
                  <T size={12} weight="700" lines={1}>{garmentName(p.name)}</T>
                  <T size={10} color={c.muted}>{p.code}</T>
                </View>
                <T size={13} weight="700">{money(salePrice(state, p))}</T>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      )}
    </Sheet>
  );
}
