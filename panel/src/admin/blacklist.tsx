import { router, useLocalSearchParams } from "expo-router";
import { ChevronRight, Plus, Trash2, UserX } from "@/admin/icons";
import { useState } from "react";
import { View } from "react-native";
import { MotionPressable as Pressable } from "./motion";
import { BLACKLIST_REASONS, localDate, NOTES_MAX, type BlacklistEntry } from "./model";
import { statusAppearance } from "./sales";
import { useAdmin, usePalette } from "./store";
import { Button, Empty, Field, IconButton, Screen, Select, space, T, useFeedback, useTask } from "./ui";

const newEntry = (): BlacklistEntry => ({
  id: `bl-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  name: "",
  phone: "",
  destination: "",
  reason: "No retiró",
  notes: "",
  addedDate: localDate(),
  revision: 0,
});

/** Perfil → Lista negra: people who did not pick up a package or ordered as a
 * joke. A new order warns (never blocks) when its name AND destination match. */
export function BlacklistScreen() {
  const { state } = useAdmin();
  const c = usePalette();
  const list = state.blacklist ?? [];
  const add = () => router.push({ pathname: "/lista-negra/[id]", params: { id: "nuevo" } });
  return (
    <Screen
      title="Lista negra"
      back
      right={<IconButton icon={Plus} label="Añadir a la lista negra" onPress={add} />}
    >
      <View style={{ paddingTop: 4 }}>
        {list.map((entry) => (
          <Pressable
            key={entry.id}
            accessibilityRole="button"
            accessibilityLabel={`${entry.name}, ${entry.destination}`}
            onPress={() => router.push({ pathname: "/lista-negra/[id]", params: { id: entry.id } })}
            style={[space.row, { paddingHorizontal: 20, paddingVertical: 14, gap: 14 }]}
          >
            <View style={{ width: 46, height: 46, borderRadius: 23, alignItems: "center", justifyContent: "center", backgroundColor: statusAppearance["No retirado"].bg }}>
              <UserX size={21} color={statusAppearance["No retirado"].color} strokeWidth={1.8} />
            </View>
            <View style={{ flex: 1, gap: 3 }}>
              <T size={16} weight="700" lines={1}>{entry.name}</T>
              <T size={13} color={c.muted} lines={1}>
                {[entry.destination, entry.reason, entry.phone].filter(Boolean).join(" · ")}
              </T>
            </View>
            <ChevronRight size={18} color={c.muted} />
          </Pressable>
        ))}
        {!list.length && (
          <Empty title="La lista negra está vacía" subtitle="Añade a quienes no retiran paquetes o hacen pedidos de broma." />
        )}
        {!list.length && (
          <View style={space.pad}>
            <Button title="Añadir persona" icon={Plus} onPress={add} />
          </View>
        )}
      </View>
    </Screen>
  );
}

export function BlacklistEntryScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state, mutate } = useAdmin();
  const task = useTask();
  const { show } = useFeedback();
  const existing = (state.blacklist ?? []).find((e) => e.id === id);
  const [entry, setEntry] = useState<BlacklistEntry>(() => existing ?? newEntry());
  const update = (field: Partial<BlacklistEntry>) => setEntry((old) => ({ ...old, ...field }));
  const close = () => (router.canGoBack() ? router.back() : router.replace("/lista-negra"));
  if (id !== "nuevo" && !existing)
    return (
      <Screen title="Lista negra" back>
        <Empty title="Registro no encontrado" />
      </Screen>
    );
  const save = () =>
    void task.run(async () => {
      await mutate({ type: "save-blacklist", entry });
      close();
    }, existing ? "Registro actualizado" : "Añadido a la lista negra");
  const remove = () =>
    show({
      title: "Quitar de la lista negra",
      message: `${entry.name} dejará de generar alertas en los pedidos nuevos.`,
      actionTitle: "Quitar",
      action: () =>
        void task.run(async () => {
          await mutate({ type: "delete-blacklist", id: entry.id });
          close();
        }, "Quitado de la lista negra"),
    });
  return (
    <Screen
      title={existing ? "Editar registro" : "Añadir persona"}
      back
      footer={<Button title="Guardar" busy={task.busy} onPress={save} />}
    >
      <View style={[space.pad, { gap: 12, paddingTop: 8 }]}>
        <Field inset label="Nombre" value={entry.name} onChangeText={(name) => update({ name })} placeholder="Nombre y apellido" autoCapitalize="words" />
        <Field inset label="Teléfono (opcional)" value={entry.phone} onChangeText={(phone) => update({ phone })} keyboardType="phone-pad" inputMode="tel" maxLength={30} />
        <Field inset label="Destino" value={entry.destination} onChangeText={(destination) => update({ destination })} placeholder="Municipio o dirección" />
        <Select
          label="Motivo"
          value={entry.reason}
          options={[...BLACKLIST_REASONS]}
          onChange={(reason) => update({ reason: reason as BlacklistEntry["reason"] })}
        />
        <Field
          inset
          label="Notas (opcional)"
          value={entry.notes}
          onChangeText={(notes) => update({ notes })}
          multiline
          maxLength={NOTES_MAX}
          style={{ minHeight: 60, textAlignVertical: "top" }}
        />
        {existing && <Button secondary icon={Trash2} title="Quitar de la lista negra" onPress={remove} />}
      </View>
    </Screen>
  );
}
