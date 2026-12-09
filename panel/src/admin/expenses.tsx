import { router, useLocalSearchParams } from "expo-router";
import { ReceiptText } from "@/admin/icons";
import { memo, useState } from "react";
import { Platform, View } from "react-native";
import { listRow, listRowStyle } from "./list-row";
import { MotionPressable } from "./motion";
import {
  EXPENSE_CATEGORIES,
  EXPENSE_METHODS,
  localDate,
  money,
  parseMoney,
  uuid,
  weekDates,
  type Expense,
} from "./model";
import { useAdmin, usePalette } from "./store";
import { useDayState } from "./today";
import { AddButton, matchesSearch, stripFill, useCalendarHeading } from "./week";
import { EntranceSection } from "./startup";
import {
  Button,
  Card,
  Chips,
  DateField,
  Empty,
  Field,
  Screen,
  Select,
  space,
  T,
  useFeedback,
  useTask,
  useProgressive,
} from "./ui";

const isWeb = Platform.OS === "web";

/** Memoised: opening or leaving the tab does not draw its content again. */
export const ExpensesScreen = memo(function ExpensesScreen() {
  const { state } = useAdmin();
  const c = usePalette();
  const [date, setDate] = useDayState();
  const [selected, setSelected] = useState("");
  const [category, setCategory] = useState("");
  const [summary, setSummary] = useState(false);
  const days = weekDates(date);
  const weekly = state.expenses.filter((expense) =>
    days.includes(expense.date),
  );
  const open = (id: string) =>
    router.push({ pathname: "/gasto/[id]", params: { id } });
  const { bar, heading, query } = useCalendarHeading({
    title: "Gastos",
    searchPlaceholder: "Buscar gasto",
    menu: {
      "Ir a hoy": () => {
        setDate(localDate());
        setSelected(localDate());
      },
      [summary ? "Ocultar resumen" : "Ver resumen"]: () =>
        setSummary(!summary),
      "Nuevo gasto": () => open("nuevo"),
    },
    date,
    selected,
    onSelect: setSelected,
    onChangeWeek: (next) => {
      setDate(next);
      setSelected("");
    },
  });
  // A search looks through every date.
  const searching = !!query.trim();
  const entries = (searching ? state.expenses : weekly)
    .filter(
      (expense) =>
        (searching
          ? matchesSearch(query, expense.description, expense.category, expense.notes)
          : !selected || expense.date === selected) &&
        (!category || expense.category === category),
    )
    .sort((a, b) => b.date.localeCompare(a.date));
  const shown = useProgressive(entries.length);
  return (
    <Screen
      black
      plain
      calendarHeader
      floating={<AddButton label="Nuevo gasto" onPress={() => open("nuevo")} />}
      bar={bar}
      headerChildren={heading}
    >
      <EntranceSection delay={170}>
        <Chips
          compact
          options={["Todos", ...EXPENSE_CATEGORIES]}
          value={category || "Todos"}
          onChange={(value) => setCategory(value === "Todos" ? "" : value)}
        />
      </EntranceSection>
      <View style={{ paddingHorizontal: 14, gap: 9 }}>
        {summary && (
        <EntranceSection delay={170}>
          <Card style={space.between}>
            <View style={{ gap: 4 }}>
              <T color={c.muted} size={13} weight="600">
                Gastos de la semana
              </T>
              <T size={30} weight="700">
                {money(
                  weekly.reduce((total, expense) => total + expense.amount, 0),
                )}
              </T>
            </View>
            <ReceiptText size={27} color={c.muted} strokeWidth={1.5} />
          </Card>
        </EntranceSection>
        )}
        {entries.slice(0, shown).map((expense, index) => (
          <EntranceSection
            key={expense.id}
            delay={235 + Math.min(index, 3) * 55}
          >
            <View {...listRow} style={[listRowStyle, { borderRadius: 20 }]}>
            <MotionPressable
              row
              motionDisabled={isWeb}
              accessibilityRole="button"
              accessibilityLabel={`Editar gasto ${expense.description || expense.category}`}
              onPress={() => open(expense.id)}
              style={[
                space.between,
                {
                  minHeight: 76,
                  gap: 10,
                  paddingVertical: 12,
                  paddingLeft: 8,
                  paddingRight: 14,
                  borderRadius: 20,
                  borderCurve: "continuous",
                  backgroundColor: stripFill(c.dark),
                },
              ]}
            >
              <View style={{ width: 52, height: 52, borderRadius: 26, alignItems: "center", justifyContent: "center", backgroundColor: c.dark ? c.subtle : "#ECEEEA" }}>
                <ReceiptText size={23} strokeWidth={1.6} color={c.muted} />
              </View>
              <View style={{ flex: 1, gap: 6 }}>
                <T size={15} weight="600" lines={1}>
                  {expense.description || expense.category}
                </T>
                <T size={13} color={c.muted} lines={1}>
                  {[
                    expense.category,
                    expense.method !== "Sin especificar" && expense.method,
                    new Date(`${expense.date}T12:00:00`).toLocaleDateString("es-SV", { day: "numeric", month: "short" }),
                  ].filter(Boolean).join(" · ")}
                </T>
              </View>
              <T size={13} weight="600" style={{ alignSelf: "flex-start", marginTop: 5 }}>{money(expense.amount)}</T>
            </MotionPressable>
            </View>
          </EntranceSection>
        ))}
        {!entries.length && (
          <EntranceSection delay={235}>
            <Empty
              title={
                category
                  ? `Sin gastos de ${category}`
                  : selected
                  ? "Sin gastos registrados ese día"
                  : "Sin gastos registrados esta semana"
              }
              subtitle="Registra guías, empaques, publicidad u otros gastos del negocio."
            />
          </EntranceSection>
        )}
      </View>
    </Screen>
  );
});

export function EditExpenseScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state, mutate } = useAdmin();
  const existing = state.expenses.find((expense) => expense.id === id);
  const task = useTask();
  const { show } = useFeedback();
  const c = usePalette();
  const [draft, setDraft] = useState<Expense>(
    () =>
      existing ?? {
        id: uuid(),
        date: localDate(),
        category: "Guías",
        description: "",
        amount: 0,
        method: "Sin especificar",
        notes: "",
        revision: 0,
      },
  );
  const [amount, setAmount] = useState(
    existing ? (existing.amount / 100).toFixed(2) : "",
  );
  const close = () =>
    router.canGoBack() ? router.back() : router.replace("/gastos");
  const update = (changes: Partial<Expense>) =>
    setDraft((previous) => ({ ...previous, ...changes }));

  if (!existing && id !== "nuevo")
    return (
      <Screen title="Gasto" back>
        <Empty title="Gasto no encontrado" />
      </Screen>
    );

  const save = () =>
    void task.run(
      async () => {
        await mutate({
          type: "save-expense",
          expense: { ...draft, amount: parseMoney(amount) },
        });
        close();
      },
      existing ? "Gasto actualizado" : "Gasto registrado",
    );
  const remove = () =>
    show({
      title: "Eliminar gasto",
      message: `Se eliminará ${draft.description || draft.category} por ${money(draft.amount)}.`,
      actionTitle: "Eliminar gasto",
      action: () =>
        void task.run(async () => {
          await mutate({
            type: "delete-expense",
            id: draft.id,
            revision: draft.revision,
          });
          close();
        }, "Gasto eliminado"),
    });
  return (
    <Screen title={existing ? "Editar gasto" : "Nuevo gasto"} back>
      <View style={[space.pad, { gap: 12, paddingTop: 8 }]}>
        <View style={{ flexDirection: "row" }}>
          <DateField
            label="Fecha"
            value={draft.date}
            onChange={(date) => update({ date })}
          />
        </View>
        <Select
          label="Categoría"
          value={draft.category}
          options={[...EXPENSE_CATEGORIES]}
          onChange={(category) =>
            update({ category: category as Expense["category"] })
          }
        />
        <Field
          inset
          label="Descripción"
          placeholder="Ej. Recarga de guías C807"
          value={draft.description}
          onChangeText={(description) => update({ description })}
        />
        <Field
          inset
          label="Monto ($)"
          value={amount}
          onChangeText={setAmount}
          keyboardType="decimal-pad"
          inputMode="decimal"
          placeholder="0.00"
        />
        <Select
          label="Método"
          value={draft.method}
          options={[...EXPENSE_METHODS]}
          onChange={(method) => update({ method: method as Expense["method"] })}
        />
        <Field
          inset
          label="Notas"
          placeholder="Opcional"
          value={draft.notes}
          onChangeText={(notes) => update({ notes })}
          multiline
          style={{ minHeight: 62, textAlignVertical: "top" }}
        />
        <Button title="Guardar gasto" busy={task.busy} onPress={save} />
        {existing && (
          <MotionPressable
            accessibilityRole="button"
            accessibilityLabel="Eliminar gasto"
            disabled={task.busy}
            onPress={remove}
            style={{
              minHeight: 44,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <T color={c.dark ? "#F3A59C" : "#AB392F"} weight="600">
              Eliminar gasto
            </T>
          </MotionPressable>
        )}
      </View>
    </Screen>
  );
}
