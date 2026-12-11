import {
  liquidSpring,
  MotionPressable as Pressable,
  useMotion,
} from "./motion";
import { router } from "expo-router";
import {
  Camera,
  Check,
  CircleDollarSign,
  ImagePlus,
  Minus,
  Plus,
  Printer,
  ShieldAlert,
  Trash2,
  Wallet,
  X,
} from "@/admin/icons";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated, {
  cancelAnimation,
  interpolateColor,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import {
  blacklistMatches,
  CARRIERS,
  C807_BASE,
  C807_MINIMUM,
  C807_THRESHOLD,
  draftCodeError,
  draftFreeShipping,
  draftUnitPrice,
  localDate,
  money,
  NOTES_MAX,
  priceDraft,
  returnable,
  requireCarrier,
  requireChannel,
  validateDraft,
  type Carrier,
  type Channel,
  type Order,
  type Payment,
  type Size,
  garmentName,
} from "./model";
import { goHome } from "./desktop/desk";
import { useDesktopWeb } from "./desktop/use-desktop";
import { pickPackagePhoto } from "./package-photo";
import { OrderSummary, statusAppearance } from "./sales";
import { useAdmin, useDraft, usePalette } from "./store";
import { DestinationField } from "./destination-field";
import {
  Button,
  DateField,
  Empty,
  Field,
  IconButton,
  Photo,
  Screen,
  Select,
  space,
  T,
  useFeedback,
  useTask,
} from "./ui";

function DraftItems() {
  const { state } = useAdmin();
  const { draft, setDraft } = useDraft();
  const c = usePalette();
  return (
    <View style={{ gap: 7 }}>
      {draft.items.map((item) => {
        const p = state.products.find((p) => p.id === item.productId);
        return (
          <View
            key={`${item.productId}:${item.size}`}
            style={[
              space.row,
              {
                backgroundColor: c.field,
                borderRadius: 10,
                paddingLeft: 6,
                gap: 10,
                minHeight: 52,
              },
            ]}
          >
            <Photo uri={p?.images?.[0]} index={p?.photos?.[0]} size={36} />
            <T size={12} weight="700" style={{ flex: 1 }} lines={1}>
              {garmentName(p?.name)}
            </T>
            <T size={12}>
              {item.size} × {item.quantity}
            </T>
            <T size={12} weight="700">
              {money(p ? draftUnitPrice(state, draft, p) * item.quantity : 0)}
            </T>
            <IconButton
              size={34}
              icon={Trash2}
              motionDisabled
              label={`Quitar ${p?.name} talla ${item.size}`}
              onPress={() =>
                setDraft((old) => ({
                  ...old,
                  items: old.items.filter(
                    (i) =>
                      !(i.productId === item.productId && i.size === item.size),
                  ),
                }))
              }
            />
          </View>
        );
      })}
    </View>
  );
}
/** Exchange only: which garments of the original order the customer sends
 * back (some or all). They return to the stock when the exchange is saved. */
export function ReturnedItemsPicker() {
  const { state } = useAdmin();
  const { draft, setDraft } = useDraft();
  const c = usePalette();
  const original = state.orders.find((o) => o.id === draft.exchangeOf);
  if (!original) return null;
  const available = returnable(original, state.orders);
  const nameOf = (productId: string, size: Size) =>
    original.items.find((i) => i.productId === productId && i.size === size)?.name ?? productId;
  const chosen = (productId: string, size: Size) =>
    draft.returnedItems?.find((r) => r.productId === productId && r.size === size)?.quantity ?? 0;
  const set = (productId: string, size: Size, quantity: number) =>
    setDraft((old) => ({
      ...old,
      returnedItems: [
        ...(old.returnedItems ?? []).filter((r) => !(r.productId === productId && r.size === size)),
        ...(quantity > 0 ? [{ productId, size, quantity }] : []),
      ],
    }));
  return (
    <View style={{ gap: 7 }}>
      <T size={20} weight="700" style={{ marginTop: 4 }}>
        Prendas que devuelve
      </T>
      {available.length === 0 && (
        <T size={13} color={c.muted}>
          Ya se devolvieron todas las prendas de este pedido.
        </T>
      )}
      {available.map((item) => {
        const quantity = chosen(item.productId, item.size);
        return (
          <View
            key={`${item.productId}:${item.size}`}
            style={[space.row, { backgroundColor: c.field, borderRadius: 10, paddingLeft: 12, gap: 10, minHeight: 52 }]}
          >
            <T size={12} weight="700" style={{ flex: 1 }} lines={1}>
              {nameOf(item.productId, item.size)}
            </T>
            <T size={12}>{item.size}</T>
            <IconButton
              size={34}
              icon={Minus}
              motionDisabled
              label={`Devolver una menos de ${nameOf(item.productId, item.size)} talla ${item.size}`}
              onPress={() => set(item.productId, item.size, Math.max(0, quantity - 1))}
            />
            <T size={13} weight="700" style={{ minWidth: 18, textAlign: "center" }}>
              {quantity}
            </T>
            <IconButton
              size={34}
              icon={Plus}
              motionDisabled
              label={`Devolver una más de ${nameOf(item.productId, item.size)} talla ${item.size}`}
              onPress={() => set(item.productId, item.size, Math.min(item.quantity, quantity + 1))}
            />
          </View>
        );
      })}
      <T size={12} color={c.muted}>
        Las prendas devueltas se suman solas al inventario al guardar.
      </T>
    </View>
  );
}
const paymentOptions = [
  {
    label: "Pendiente",
    icon: CircleDollarSign,
    fill: "#FBF2DD",
    ink: "#6E5726",
  },
  { label: "En caja", icon: Wallet, fill: "#E7F2E9", ink: "#356247" },
] as const;

function DraftPayment({
  value,
  onChange,
}: {
  value: Payment;
  onChange: (value: Payment) => void;
}) {
  const c = usePalette();
  const { animate } = useMotion();
  const [width, setWidth] = useState(0);
  const cell = Math.max(0, (width - 8) / 2);
  const selected = value === "En caja" ? 1 : 0;
  const pendingFill = paymentOptions[0].fill;
  const cashFill = paymentOptions[1].fill;
  const position = useSharedValue(selected);
  const pressure = useSharedValue(0);
  const choose = (index: number) => {
    if (index !== selected) onChange(paymentOptions[index].label);
  };
  useEffect(() => {
    position.set(animate ? withSpring(selected, liquidSpring) : selected);
  }, [animate, position, selected]);

  const pan = usePanGesture({
    enabled: cell > 0,
    activeOffsetX: [-6, 6],
    failOffsetY: [-13, 13],
    onActivate: () => {
      cancelAnimation(position);
      if (animate) pressure.set(withTiming(1, { duration: 110 }));
    },
    onUpdate: ({ x }) =>
      position.set(Math.max(0, Math.min(1, (x - 4) / cell - 0.5))),
    onDeactivate: ({ canceled }) => {
      const next = canceled ? selected : Math.round(position.get());
      position.set(animate ? withSpring(next, liquidSpring) : next);
      pressure.set(animate ? withSpring(0, liquidSpring) : 0);
      if (!canceled) runOnJS(choose)(next);
    },
  });
  const lens = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(
      position.get(),
      [0, 1],
      [pendingFill, cashFill],
    ),
    transform: [
      { translateX: position.get() * cell },
      { scaleX: 1 + pressure.get() * 0.055 },
      { scaleY: 1 - pressure.get() * 0.095 },
    ],
  }));

  return (
    <GestureDetector gesture={pan} touchAction="pan-y">
      <View
        testID="order-payment-switch"
        collapsable={false}
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
        style={{
          flexDirection: "row",
          backgroundColor: c.surface,
          padding: 4,
          borderRadius: 13,
        }}
      >
        {cell > 0 && (
          <Animated.View
            pointerEvents="none"
            testID="order-payment-lens"
            style={[
              {
                position: "absolute",
                top: 4,
                bottom: 4,
                left: 4,
                width: cell,
                borderRadius: 9,
                borderWidth: StyleSheet.hairlineWidth,
                borderColor: "rgba(0,0,0,.08)",
              },
              lens,
            ]}
          />
        )}
        {paymentOptions.map(({ label, icon: Icon, fill, ink }, index) => (
          <Pressable
            key={label}
            accessibilityRole="button"
            accessibilityState={{ selected: index === selected }}
            onPress={() => {
              if (animate && index !== selected) {
                pressure.set(
                  withSequence(
                    withTiming(1, { duration: 85 }),
                    withSpring(0, liquidSpring),
                  ),
                );
              }
              choose(index);
            }}
            style={{
              flex: 1,
              minHeight: 44,
              borderRadius: 9,
              backgroundColor:
                cell === 0 && index === selected ? fill : "transparent",
              flexDirection: "row",
              gap: 8,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icon size={16} color={index === selected ? ink : c.muted} />
            <T size={13} weight="600" color={index === selected ? ink : c.ink}>
              {label}
            </T>
          </Pressable>
        ))}
      </View>
    </GestureDetector>
  );
}

/** PC only: the phone has its own form (order-flow.tsx). */
export function DesktopCompleteOrder() {
  const { state, mutate, startOrder } = useAdmin();
  const { draft, setDraft } = useDraft();
  const c = usePalette();
  const task = useTask();
  // Only when BOTH the name and the destination match someone blacklisted.
  const flagged = blacklistMatches(state, draft.customer, draft.destination);
  const update = (field: Partial<typeof draft>) =>
    setDraft((previous) => ({ ...previous, ...field }));
  const codeError = draftCodeError(state, draft.discountCode);
  const freeShipping = draftFreeShipping(state, draft);
  let subtotal = 0;
  let shipping = 0;
  let commission = 0;
  try {
    const priced = priceDraft(state, draft);
    subtotal = priced.subtotal;
    shipping = priced.shipping;
    commission = priced.commission;
  } catch {}
  const review = () =>
    void task.run(() => {
      validateDraft(state, draft);
      router.push("/nuevo/revisar");
    });
  // Saving straight from the form returns to Ventas (app and web alike).
  const save = () =>
    void task.run(async () => {
      validateDraft(state, draft);
      const id = draft.id;
      const saved = await mutate({ type: "save-order", draft, date: localDate() });
      if (!saved.orders.some((o) => o.id === id))
        throw new Error("El pedido no se pudo guardar.");
      startOrder();
      goHome("/");
    }, "Pedido guardado");
  // Subtotal, shipping, total and the save button, ending the form.
  const summary = (
    <OrderPriceSummary
      subtotal={subtotal}
      shipping={shipping}
      commission={commission}
      carrier={draft.carrier}
      payment={draft.payment}
      busy={task.busy}
      disabled={!draft.items.length}
      onSave={save}
    />
  );
  const printLink = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Revisar para imprimir"
      onPress={review}
      style={[space.row, { backgroundColor: c.surface, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16, gap: 6 }]}
    >
      <Printer size={14} color={c.ink} />
      <T size={12} color={c.ink}>Imprimir</T>
    </Pressable>
  );
  return (
    <Screen
      back
      title="Datos del pedido"
      right={printLink}
    >
      <View style={[space.pad, { gap: 12, paddingTop: 8 }]}>
        <Field
          inset
          label="Nombre"
          value={draft.customer}
          onChangeText={(v) => update({ customer: v })}
          placeholder="Nombre del cliente"
          autoCapitalize="words"
          returnKeyType="next"
        />
        <Select
          label="Origen"
          value={draft.channel}
          options={["WhatsApp", "Instagram", "Messenger"]}
          onChange={(v) => update({ channel: v as Channel })}
        />
        <View style={space.between}>
          <T size={20} weight="700">
            Prendas
          </T>
          <IconButton
            icon={Plus}
            size={32}
            label="Añadir otra prenda"
            onPress={() => router.push("/nuevo")}
          />
        </View>
        <DraftItems />
        {!draft.items.length && (
          <Button
            secondary
            title="Añadir prenda"
            onPress={() => router.push("/nuevo")}
          />
        )}
        {draft.exchangeOf && <ReturnedItemsPicker />}
        {!draft.exchangeOf && (
          <Field
            inset
            label="Código de descuento"
            value={draft.discountCode ?? ""}
            onChangeText={(v) => update({ discountCode: v.replace(/\s+/g, "").toUpperCase().slice(0, 30) })}
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={30}
          />
        )}
        {!draft.exchangeOf && !!codeError && (
          <T size={13} color={statusAppearance["No retirado"].color}>{codeError}</T>
        )}
        <T size={20} weight="700" style={{ marginTop: 4 }}>
          Entrega
        </T>
        <DestinationField
          carrier={draft.carrier}
          value={draft.destination}
          onChangeText={(v) => update({ destination: v })}
          placeholder="Municipio o dirección"
        />
        {flagged.length > 0 && (
          // Discreet: it never blocks saving, sometimes the customer is forgiven.
          // Tapping it opens that person's record in the blacklist.
          <Pressable
            testID="blacklist-alert"
            accessibilityRole="button"
            accessibilityLabel={`Revisar a ${flagged[0].name} en la lista negra`}
            onPress={() => router.push({ pathname: "/lista-negra/[id]", params: { id: flagged[0].id } })}
            style={[space.row, { gap: 10, padding: 12, borderRadius: 11, backgroundColor: statusAppearance["No retirado"].bg }]}
          >
            <ShieldAlert size={18} color={statusAppearance["No retirado"].color} />
            <T size={13} color={statusAppearance["No retirado"].color} style={{ flex: 1 }}>
              Quizá haya que revisar este pedido: {flagged[0].name} ({flagged[0].destination}) está en tu lista negra · {flagged[0].reason}.
            </T>
            <T size={13} weight="700" color={statusAppearance["No retirado"].color}>Ver</T>
          </Pressable>
        )}
        <View style={{ flexDirection: "row", gap: 10, alignItems: "stretch" }}>
          <DateField
            value={draft.pickupDate}
            onChange={(v) => update({ pickupDate: v })}
          />
          <Field
            inset
            grow
            label={freeShipping ? "Envío gratis (código)" : draft.carrier === "C807" ? "Envío C807" : "Envío cobrado"}
            value={freeShipping ? "0.00" : draft.shipping}
            editable={!freeShipping}
            onChangeText={(v) => update({ shipping: v })}
            keyboardType="decimal-pad"
            inputMode="decimal"
          />
        </View>
        {draft.carrier === "C807" && (
          <T size={12} color={c.muted}>
            {c807Note(draft.payment, subtotal + shipping, commission)}
          </T>
        )}
        <Select
          label="Encomienda"
          value={draft.carrier}
          options={[...CARRIERS]}
          // C807 starts at its usual $4.50 shipping, which stays editable.
          onChange={(v) => update(v === "C807" && draft.carrier !== "C807" ? { carrier: v as Carrier, shipping: (C807_BASE / 100).toFixed(2) } : { carrier: v as Carrier })}
        />
        <T size={20} weight="700">
          Cobro
        </T>
        <DraftPayment
          value={draft.payment}
          onChange={(payment) => update({ payment })}
        />
        <DraftPackagePhoto
          photoId={draft.packagePhotoId}
          onChange={(packagePhotoId) => update({ packagePhotoId })}
        />
        <View style={{ marginTop: 8 }}>{summary}</View>
      </View>
    </Screen>
  );
}

/** Package photo while creating the order: one per order. The photo itself
 * is not shown here (only a "Foto guardada" notice); it shows when the order
 * is opened. */
export function DraftPackagePhoto({ photoId, onChange }: { photoId?: string; onChange: (photoId: string | undefined) => void }) {
  const c = usePalette();
  const { savePhoto } = useAdmin();
  const task = useTask();
  const { toast } = useFeedback();
  const web = process.env.EXPO_OS === "web";
  const take = (source: "camera" | "library") =>
    void task.run(async () => {
      const next = await pickPackagePhoto(source);
      if (!next) return;
      // Kept apart from the state right away; the draft holds only its id.
      onChange(await savePhoto(next));
      toast("Foto guardada");
    });
  if (photoId)
    return (
      <View style={[space.between, { minHeight: 52, paddingHorizontal: 14, borderRadius: 11, borderWidth: 1, borderColor: c.line, backgroundColor: c.field }]}>
        <View style={[space.row, { gap: 8 }]}>
          <Check size={16} color={c.ink} />
          <T size={14} weight="600">Foto del paquete guardada</T>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Quitar la foto del paquete"
          hitSlop={8}
          onPress={() => onChange(undefined)}
          style={{ width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center", backgroundColor: c.surface }}
        >
          <X size={15} color={c.ink} />
        </Pressable>
      </View>
    );
  return (
    <View style={{ flexDirection: "row", gap: 8 }}>
      {!web && (
        <Button secondary icon={Camera} title="Foto del paquete" busy={task.busy} onPress={() => take("camera")} style={{ flex: 1 }} />
      )}
      <Button secondary icon={ImagePlus} title={web ? "Foto del paquete" : "Galería"} busy={task.busy} onPress={() => take("library")} style={web ? { flex: 1 } : undefined} />
    </View>
  );
}

/** One line telling what C807 keeps and what HAKI receives. */
export function c807Note(payment: Payment, total: number, commission: number) {
  if (payment !== "Pendiente") return "Ya cobrado: C807 no cobra comisión, solo el envío.";
  const rule = total > C807_THRESHOLD ? "4% del total" : `${money(C807_MINIMUM)} (total de ${money(C807_THRESHOLD)} o menos)`;
  return `Comisión C807 ${rule}: ${money(commission)} · Recibes ${money(total - commission)}`;
}

function OrderPriceSummary({ subtotal, shipping, commission, carrier, payment, busy, disabled, onSave }: {
  subtotal: number; shipping: number; commission: number; carrier: Carrier | ""; payment: Payment; busy: boolean; disabled: boolean; onSave: () => void;
}) {
  const c = usePalette();
  return (
      <View testID="order-price-summary" style={{ gap: 10 }}>
          <View style={{ gap: 5 }}>
            <View style={space.between}>
              <T size={12} color={c.muted}>
                Subtotal
              </T>
              <T size={12}>{money(subtotal)}</T>
            </View>
            <View style={space.between}>
              <T size={12} color={c.muted}>
                {carrier === "C807" ? "Envío C807" : "Envío"}
              </T>
              <T size={12}>{money(shipping)}</T>
            </View>
            {carrier === "C807" && (
              <View style={space.between}>
                <T size={12} color={c.muted}>
                  {payment !== "Pendiente" ? "Comisión C807 (ya cobrado)" : subtotal + shipping > C807_THRESHOLD ? "Comisión C807 4% (se resta)" : "Comisión C807 (se resta)"}
                </T>
                <T size={12}>−{money(commission)}</T>
              </View>
            )}
          </View>
        <View style={space.between}>
          <T weight="700">Total a cobrar</T>
          <T size={24} weight="700">
            {money(subtotal + shipping)}
          </T>
        </View>
        {carrier === "C807" && (
          <View style={space.between}>
            <T size={12} color={c.muted}>Recibes (después de comisión)</T>
            <T size={12} weight="700">{money(subtotal + shipping - commission)}</T>
          </View>
        )}
        <Button
          title="Guardar pedido"
          icon={Check}
          busy={busy}
          disabled={disabled}
          onPress={onSave}
        />
      </View>
  );
}
export function ReviewOrderScreen() {
  const { state, mutate, startOrder } = useAdmin();
  const { draft, setDraft } = useDraft();
  const desktop = useDesktopWeb();
  const c = usePalette();
  const task = useTask();
  const feedback = useFeedback();
  let order: Order | undefined;
  let error = "";
  try {
    order = {
      ...draft,
      ...validateDraft(state, draft),
      channel: requireChannel(draft.channel),
      carrier: requireCarrier(draft.carrier),
      number: "Nuevo pedido",
      createdDate: localDate(),
      status: "Tomado",
    };
  } catch (e) {
    error = (e as Error).message;
  }
  async function save() {
    const saved = await mutate({
      type: "save-order",
      draft,
      date: localDate(),
    });
    const id = draft.id;
    if (!saved.orders.some((o) => o.id === id))
      throw new Error("El pedido no se pudo guardar.");
    startOrder();
    router.replace({ pathname: "/pedido/[id]", params: { id } });
  }
  return (
    <Screen
      title="Revisar pedido"
      back
      right={
        <IconButton
          icon={Printer}
          label="Imprimir resumen"
          onPress={() =>
            feedback.show({
              title: "Imprimir",
              message: "Imprimir todavía no está disponible en esta versión.",
            })
          }
        />
      }
      footer={
        order ? (
          <Button
            title="Guardar pedido"
            busy={task.busy}
            icon={Check}
            onPress={() => void task.run(save, "Pedido guardado")}
          />
        ) : (
          <Button title="Completar los datos" onPress={() => router.back()} />
        )
      }
    >
      <View style={[space.pad, { gap: 18, paddingTop: 12 }]}>
        {order ? (
          <>
            <OrderSummary order={order} />
            <View style={space.between}>
              <T color={c.muted}>Estado del cobro</T>
              <T weight="600">{order.payment}</T>
            </View>
            {/* On the computer the order is taken in its own form. */}
            {!desktop && (
              <>
                <Field
                  inset
                  label="Notas"
                  placeholder="Opcional"
                  value={draft.notes ?? ""}
                  onChangeText={(notes) =>
                    setDraft((old) => ({ ...old, notes }))
                  }
                  maxLength={NOTES_MAX}
                  multiline
                  style={{ fontSize: 16, minHeight: 46, textAlignVertical: "top" }}
                />
                <DraftPackagePhoto
                  photoId={draft.packagePhotoId}
                  onChange={(packagePhotoId) =>
                    setDraft((old) => ({ ...old, packagePhotoId }))
                  }
                />
              </>
            )}
          </>
        ) : (
          <Empty title="Revisa el pedido" subtitle={error} />
        )}
      </View>
    </Screen>
  );
}
