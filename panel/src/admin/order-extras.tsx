import { Image } from "expo-image";
import { router } from "expo-router";
import { Archive, Camera, Check, ImagePlus, Repeat, RotateCcw, Trash2, X } from "@/admin/icons";
import { useEffect, useId, useState } from "react";
import { ActivityIndicator, Modal, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { draftFromOrder, money, NOTES_MAX, shownNumber, type Order, type OrderStatus } from "./model";
import { setTopVeil } from "./native-feel";
import { pickPackagePhoto } from "./package-photo";
import { useAdmin, usePalette } from "./store";
import { Button, Field, T, useFeedback, useTask } from "./ui";

/** The package photo, seen when an order is opened (never on cards or
 * lists). One per order: with a photo there is only an X in its top-right
 * corner, which removes it and brings the camera back. */
/** What to show for an order's package photo: the stored one (by id), or the
 * image still written inside an order not yet moved to the photo store. */
function usePackagePhotoUri(order: Order) {
  const { photoUri } = useAdmin();
  // Server photo (live data) or a photo kept on this device.
  const id = order.photoRef ?? order.packagePhotoId;
  const orderId = order.id;
  const [loaded, setLoaded] = useState<{ id: string; uri: string | null } | null>(null);
  useEffect(() => {
    if (!id) return;
    let live = true;
    photoUri(id, orderId).then(
      (uri) => live && setLoaded({ id, uri }),
      () => live && setLoaded({ id, uri: null }),
    );
    return () => {
      live = false;
    };
  }, [id, orderId, photoUri]);
  if (!id) return { uri: order.packagePhoto ?? null, loading: false };
  return loaded?.id === id ? { uri: loaded.uri, loading: false } : { uri: null, loading: true };
}

/** The notes of a saved order, written right on it. */
export function OrderNotes({ order, bare = false }: { order: Order; bare?: boolean }) {
  const { mutate } = useAdmin();
  const task = useTask();
  const [text, setText] = useState(order.notes ?? "");
  if (order.archived)
    return order.notes ? (
      <View style={{ gap: 10 }}>
        {!bare && <T size={18} weight="700">Notas</T>}
        <T size={14}>{order.notes}</T>
      </View>
    ) : null;
  const changed = text.trim() !== (order.notes ?? "");
  return (
    <View style={{ gap: 10 }}>
      {!bare && <T size={18} weight="700">Notas</T>}
      <Field
        inset
        label="Notas del pedido"
        placeholder="Opcional"
        value={text}
        onChangeText={setText}
        maxLength={NOTES_MAX}
        multiline
        style={{ fontSize: 16, minHeight: 46, textAlignVertical: "top" }}
      />
      {changed && (
        <Button
          title="Guardar notas"
          icon={Check}
          busy={task.busy}
          onPress={() =>
            void task.run(
              () =>
                mutate({
                  type: "edit-order",
                  id: order.id,
                  draft: { ...draftFromOrder(order), notes: text },
                }),
              "Notas guardadas",
            )
          }
        />
      )}
    </View>
  );
}

export function PackagePhoto({ order }: { order: Order }) {
  const { mutate, savePhoto } = useAdmin();
  const c = usePalette();
  const task = useTask();
  const { toast } = useFeedback();
  const [viewing, setViewing] = useState(false);
  const web = process.env.EXPO_OS === "web";
  const photo = usePackagePhotoUri(order);
  const hasPhoto = Boolean(order.photoRef || order.packagePhotoId || order.packagePhoto);
  const take = (source: "camera" | "library") =>
    void task.run(async () => {
      const picked = await pickPackagePhoto(source);
      if (!picked) return;
      await mutate({ type: "package-photo", id: order.id, photoId: await savePhoto(picked) });
      toast("Foto guardada");
    });
  return (
    <View style={{ gap: 10 }}>
      <T size={18} weight="700">Foto del paquete</T>
      {hasPhoto ? (
        <View>
          <Pressable
            accessibilityRole="imagebutton"
            accessibilityLabel={`Ver en grande la foto del paquete de ${order.customer}`}
            disabled={!photo.uri}
            onPress={() => setViewing(true)}
          >
            {photo.uri ? (
              <Image
                source={{ uri: photo.uri }}
                contentFit="contain"
                style={{ width: "100%", aspectRatio: 4 / 3, borderRadius: 14, backgroundColor: c.surface }}
              />
            ) : (
              <View style={{ width: "100%", aspectRatio: 4 / 3, borderRadius: 14, backgroundColor: c.surface, alignItems: "center", justifyContent: "center" }}>
                {photo.loading ? <ActivityIndicator color={c.muted} /> : <T size={13} color={c.muted}>No se encontró la foto</T>}
              </View>
            )}
          </Pressable>
          {photo.uri && <PhotoViewer uri={photo.uri} visible={viewing} onClose={() => setViewing(false)} />}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Eliminar la foto del paquete"
            hitSlop={8}
            disabled={task.busy}
            onPress={() => void task.run(() => mutate({ type: "package-photo", id: order.id, photoId: null }), "Foto eliminada")}
            style={({ pressed }) => ({
              position: "absolute",
              top: 10,
              right: 10,
              width: 34,
              height: 34,
              borderRadius: 17,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: "rgba(0,0,0,0.6)",
              opacity: pressed ? 0.7 : 1,
            })}
          >
            <X size={18} color="#FFFFFF" strokeWidth={2.4} />
          </Pressable>
        </View>
      ) : (
        <View style={{ flexDirection: "row", gap: 8 }}>
          {!web && (
            <Button secondary icon={Camera} title="Cámara" busy={task.busy} onPress={() => take("camera")} style={{ flex: 1 }} />
          )}
          <Button
            secondary
            icon={ImagePlus}
            title={web ? "Elegir foto" : "Galería"}
            busy={task.busy}
            onPress={() => take("library")}
            style={{ flex: 1 }}
          />
        </View>
      )}
    </View>
  );
}

/** Only the photo, full screen on black. Tap anywhere or the X to close. */
export function PhotoViewer({ uri, visible, onClose }: { uri: string; visible: boolean; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const id = useId();
  useEffect(() => {
    if (!visible) return;
    setTopVeil(id, "#000000", 1);
    return () => setTopVeil(id, "#000000", 0);
  }, [id, visible]);
  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Cerrar la foto"
        onPress={onClose}
        style={{ flex: 1, backgroundColor: "#000000", justifyContent: "center" }}
      >
        <Image source={{ uri }} contentFit="contain" style={{ width: "100%", height: "100%" }} />
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Cerrar"
        hitSlop={10}
        onPress={onClose}
        style={{ position: "absolute", top: Math.max(insets.top, 16) + 6, right: 18, width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.18)" }}
      >
        <X size={20} color="#FFFFFF" strokeWidth={2.4} />
      </Pressable>
    </Modal>
  );
}

/** Changes an order's status. "No retirado" cancels the sale (garments back
 * to stock, balance not counted): `change` asks first; `cancel`, which takes
 * a swipe and a touch, does it at once. */
export function useStatusChange(order: Order) {
  const { mutate } = useAdmin();
  const { show } = useFeedback();
  const task = useTask();
  const apply = (status: OrderStatus, success?: string) =>
    void task.run(() => mutate({ type: "status", id: order.id, status }), success);
  const change = (status: OrderStatus, success?: string) => {
    if (status === order.status) return;
    if (status !== "No retirado") return apply(status, success);
    show({
      title: "Marcar como No retirado",
      message: `La venta de ${order.customer} por ${money(order.total)} se cancela: sus prendas vuelven al inventario y deja de contar en ventas y cobros.${
        order.payment === "En caja" ? " El cobro registrado se recupera si después lo cambias a otro estado." : ""
      }`,
      actionTitle: "Marcar No retirado",
      action: () => apply(status, success),
    });
  };
  const cancel = () => {
    if (order.status === "No retirado" || order.archived) return;
    void task.run(() =>
      mutate({ type: "status", id: order.id, status: "No retirado" }, true),
    );
  };
  return { change, cancel, busy: task.busy };
}

/** On an exchange: which order it replaces and what the customer sent back. */
export function ExchangeInfo({ order }: { order: Order }) {
  const { state } = useAdmin();
  const c = usePalette();
  if (!order.exchangeOf) return null;
  const original = state.orders.find((o) => o.id === order.exchangeOf);
  const back = (order.returned ?? []).map((r) => `${r.name} ${r.size} × ${r.quantity}`).join(", ");
  return (
    <View style={{ gap: 4 }}>
      <T size={13} weight="700">
        {`Cambio${original && shownNumber(original) ? ` del pedido ${shownNumber(original)}` : ""}`}
      </T>
      <T size={13} color={c.muted}>
        {back ? `Devolvió: ${back} (ya en el inventario)` : "No devolvió prendas"}
      </T>
    </View>
  );
}

/** Starts a garment exchange for an order: a new order linked to this one,
 * free garments, shipping charged twice (back to us and out again). It is a
 * real order, so it shows in Ventas and Cobros and moves stock as usual. */
export function ExchangeButton({ order }: { order: Order }) {
  const { startExchange } = useAdmin();
  if (order.archived || order.status === "No retirado") return null;
  return (
    <Button
      secondary
      icon={Repeat}
      title="Cambio de prenda"
      onPress={() => {
        startExchange(order);
        router.push("/nuevo");
      }}
    />
  );
}

/** Archive a sale (garments back to stock), restore it, or delete it for
 * good once archived. Deleting always asks first. */
export function OrderArchiveActions({ order }: { order: Order }) {
  const { mutate } = useAdmin();
  const { show } = useFeedback();
  const task = useTask();
  if (!order.archived)
    return (
      <Button
        secondary
        icon={Archive}
        title="Archivar venta"
        busy={task.busy}
        onPress={() => void task.run(() => mutate({ type: "archive-order", id: order.id }), "Venta archivada")}
      />
    );
  return (
    <View style={{ gap: 8 }}>
      <Button
        icon={RotateCcw}
        title="Restaurar venta"
        busy={task.busy}
        onPress={() => void task.run(() => mutate({ type: "restore-order", id: order.id }), "Venta restaurada")}
      />
      <Button
        secondary
        icon={Trash2}
        title="Eliminar definitivamente"
        onPress={() =>
          show({
            title: "Eliminar venta",
            message: `Se eliminará para siempre la venta de ${order.customer} por ${money(order.total)}. No se puede deshacer.`,
            actionTitle: "Eliminar",
            action: () =>
              void task.run(async () => {
                await mutate({ type: "delete-archived-order", id: order.id });
                if (router.canGoBack()) router.back();
              }, "Venta eliminada"),
          })
        }
      />
    </View>
  );
}
