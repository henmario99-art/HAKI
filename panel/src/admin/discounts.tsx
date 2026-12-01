import { router, useLocalSearchParams, type Href } from "expo-router";
import { ChevronRight, Plus, TicketPercent, Trash2 } from "@/admin/icons";
import { useState } from "react";
import { View } from "react-native";
import { MotionPressable as Pressable } from "./motion";
import { normalizeCode, type DiscountCode } from "./model";
import { useAdmin, usePalette } from "./store";
import { Button, Card, Empty, Field, IconButton, Screen, space, T, Toggle, useFeedback, useTask } from "./ui";

/** "10" → 10; empty → 0; anything else → NaN (the reducer refuses it). */
const percentOf = (value: string) => (value.trim() === "" ? 0 : /^\d+$/.test(value.trim()) ? Number(value.trim()) : NaN);
const newCode = (): DiscountCode => ({
  id: `dc-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  code: "",
  active: true,
});

/** Perfil → Descuentos: the store-wide discount (public, every garment
 * without its own discount) and the creator codes (private). */
export function DiscountsScreen() {
  const { state, mutate } = useAdmin();
  const c = usePalette();
  const task = useTask();
  const saved = state.storeDiscount ?? 0;
  const [general, setGeneral] = useState(String(saved));
  const codes = state.discountCodes ?? [];
  const add = () => router.push("/descuentos/nuevo" as Href);
  const changed = percentOf(general) !== saved;
  const saveGeneral = () =>
    void task.run(() => mutate({ type: "store-discount", percent: percentOf(general) }), "Descuento guardado");
  return (
    <Screen title="Descuentos" back right={<IconButton icon={Plus} label="Añadir código" onPress={add} />}>
      <View style={[space.pad, { gap: 12, paddingTop: 8 }]}>
        <Card style={{ gap: 12, borderRadius: 18 }}>
          <Field
            inset
            label={`Descuento general (%)`}
            value={general}
            onChangeText={(v) => setGeneral(v.replace(/\D/g, "").slice(0, 2))}
            keyboardType="number-pad"
            inputMode="numeric"
            maxLength={2}
            placeholder="0"
          />
          {changed && <Button title="Guardar" busy={task.busy} onPress={saveGeneral} />}
        </Card>
        <T size={18} weight="700" style={{ marginTop: 16 }}>
          Códigos de descuento
        </T>
      </View>
      {codes.map((code) => (
        <Pressable
          key={code.id}
          accessibilityRole="button"
          accessibilityLabel={`${code.code}, ${code.active ? "envío gratis" : "inactivo"}`}
          onPress={() => router.push(`/descuentos/${encodeURIComponent(code.id)}` as Href)}
          style={[space.row, { paddingHorizontal: 20, paddingVertical: 14, gap: 14 }]}
        >
          <View style={{ width: 46, height: 46, borderRadius: 23, alignItems: "center", justifyContent: "center", backgroundColor: c.surface }}>
            <TicketPercent size={21} color={code.active ? c.ink : c.muted} strokeWidth={1.8} />
          </View>
          <View style={{ flex: 1, gap: 3 }}>
            <T size={16} weight="700" lines={1} color={code.active ? c.ink : c.muted}>{code.code}</T>
            <T size={13} color={c.muted} lines={1}>{code.active ? "Envío gratis" : "Inactivo"}</T>
          </View>
          <ChevronRight size={18} color={c.muted} />
        </Pressable>
      ))}
      {!codes.length && (
        <View style={space.pad}>
          <Button secondary title="Añadir código" icon={Plus} onPress={add} />
        </View>
      )}
    </Screen>
  );
}

export function DiscountCodeScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state, mutate } = useAdmin();
  const task = useTask();
  const { show } = useFeedback();
  const existing = (state.discountCodes ?? []).find((e) => e.id === id);
  const [entry, setEntry] = useState<DiscountCode>(() => existing ?? newCode());
  const close = () => (router.canGoBack() ? router.back() : router.replace("/descuentos" as Href));
  if (id !== "nuevo" && !existing)
    return (
      <Screen title="Código" back>
        <Empty title="Código no encontrado" />
      </Screen>
    );
  const save = () =>
    void task.run(async () => {
      await mutate({ type: "save-discount-code", code: entry });
      close();
    }, existing ? "Código actualizado" : "Código añadido");
  const remove = () =>
    show({
      title: "Eliminar código",
      message: `${entry.code} dejará de funcionar en la tienda.`,
      actionTitle: "Eliminar",
      action: () =>
        void task.run(async () => {
          await mutate({ type: "delete-discount-code", id: entry.id });
          close();
        }, "Código eliminado"),
    });
  return (
    <Screen
      title={existing ? "Editar código" : "Nuevo código"}
      back
      footer={<Button title="Guardar" busy={task.busy} onPress={save} />}
    >
      <View style={[space.pad, { gap: 12, paddingTop: 8 }]}>
        <Field
          inset
          label="Código"
          value={entry.code}
          onChangeText={(code) => setEntry((old) => ({ ...old, code: normalizeCode(code).slice(0, 30) }))}
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={30}
        />
        <Toggle title="Activo" value={entry.active} onChange={(active) => setEntry((old) => ({ ...old, active }))} />
        {existing && <Button secondary icon={Trash2} title="Eliminar código" onPress={remove} />}
      </View>
    </Screen>
  );
}
