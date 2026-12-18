// A new order on the phone: garments, cart and form (Forma, "HAKI · Formulario
// claro"). The desktop layout keeps its own (desktop/order-pane.tsx, orders.tsx).
import { ChevronLeft, Search, X } from "@/admin/icons";
import { router } from "expo-router";
import { startTransition, useCallback, useEffect, useRef, useState } from "react";
import { ScrollView, TextInput, View } from "react-native";
import { BAR_BUTTON, TITLE } from "./bar-button";
import { CartSheet } from "./cart-sheet";
import { useDesktopWeb } from "./desktop/use-desktop";
import { headerFade, titleFade } from "./list-row";
import { mostStockFirst, type Product } from "./model";
import { MotionPressable as Pressable } from "./motion";
import { MotionSheet, withinScreen } from "./motion-sheet";
import { GarmentGrid } from "./garment-grid";
import { NewOrderForm } from "./order-form";
import { Round, useCart, useGarmentPanel, useLook } from "./order-parts";
import { goBack } from "./page-stack";
import { PasteQuoteButton } from "./paste-quote";
import {
  collectionNames,
  matchesFilter,
  PICKER_FILTERS,
  type PickerFilter,
} from "./product-filters";
import { useAdmin, usePalette } from "./store";
import {
  Empty,
  IconButton,
  Screen,
  space,
  T,
  useProgressive,
} from "./ui";

// Mario (17/12): the computer has the phone's form too, beside its list of
// garments (desktop/shell.tsx), without the liquid glass.
export function ChooseProductsScreen() {
  return useDesktopWeb() ? <NewOrderForm /> : <GarmentsScreen />;
}
export function CompleteOrderScreen() {
  return <NewOrderForm />;
}

// ---- Choosing garments ------------------------------------------------------

const ALL = "Todas";
/** What stays of the header while the list moves: the search, with its air. */
const SEARCH = { air: 10, height: 47, below: 6 };
/** The row of categories: its pills and the room around them. */
const PILLS = 6 + 32 + 2;
function GarmentsScreen() {
  const { state, storeConfig } = useAdmin();
  const c = usePalette();
  const look = useLook();
  const cart = useCart();
  const [search, setSearch] = useState("");
  const [searching, setSearching] = useState(false);
  const [category, setCategory] = useState("");
  const panel = useGarmentPanel(cart);
  const collections = collectionNames(storeConfig);
  const products = mostStockFirst(state.products).filter(
    (p) =>
      `${p.name} ${p.code}`.toLowerCase().includes(search.toLowerCase()) &&
      (!category || matchesFilter(p, category as PickerFilter, collections)),
  );
  // What fills the screen: the less there is to draw, the sooner it opens.
  const shown = useProgressive(products.length, 12);
  const some = cart.count > 0;
  const page = c.bg;
  // Mario (17/12): the "+" stumbled. While the screen slides in its rows are
  // only drawn; what moves them under a finger comes once it is still.
  const [live, setLive] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => startTransition(() => setLive(true)), 380);
    return () => clearTimeout(timer);
  }, []);
  // The same function always: choosing a garment does not draw them all again.
  const openPanel = useRef(panel.open);
  useEffect(() => {
    openPanel.current = panel.open;
  });
  const onAdd = useCallback((p: Product) => openPanel.current(p), []);
  return (
    <View style={[{ flex: 1 }, withinScreen]}>
      <Screen
        pinnedHeader
        background={page}
        headerKeeps={(searching ? SEARCH.height + SEARCH.air - 10 : 0) + PILLS + SEARCH.below}
        listKey={`${category}|${search}`}
        headerStyle={{ paddingHorizontal: 0, paddingBottom: SEARCH.below }}
        edgeBelow={2}
        headerChildren={
          <View style={{ paddingTop: 8 }}>
            <View style={{ paddingHorizontal: 19 }}>
              <View {...headerFade} style={space.between}>
              <Round
                icon={ChevronLeft}
                label="Volver"
                side="left"
                onPress={() =>
                  router.canGoBack() ? goBack() : router.replace("/")
                }
              />
              <View style={{ flexDirection: "row", gap: 10 }}>
                {/* Mario (18/12): the search waits behind a magnifier. */}
                <Round
                  icon={Search}
                  label="Buscar prenda"
                  side="right"
                  onPress={() => setSearching(!searching)}
                />
                <PasteQuoteButton size={BAR_BUTTON} bar />
              </View>
              </View>
              <View
                {...titleFade}
                style={{
                  height: TITLE.height + 8,
                  justifyContent: "center",
                  paddingLeft: TITLE.left + 1,
                }}
              >
                <T size={TITLE.size} weight="700" lines={1}>
                  Elegir prendas
                </T>
              </View>
            </View>
            {searching && (
            <View
              style={{
                marginHorizontal: 19,
                marginTop: SEARCH.air - 10,
                height: SEARCH.height,
                borderRadius: 15,
                borderCurve: "continuous",
                borderWidth: 1,
                borderColor: look.line,
                backgroundColor: look.row,
                flexDirection: "row",
                alignItems: "center",
                paddingLeft: 14,
                paddingRight: 5,
                gap: 10,
              }}
            >
              <Search size={18} color={look.muted} />
              <TextInput
                accessibilityLabel="Buscar prenda"
                placeholder="Buscar prenda"
                placeholderTextColor={look.faint}
                value={search}
                onChangeText={setSearch}
                autoCorrect={false}
                autoFocus
                style={{
                  flex: 1,
                  minWidth: 0,
                  height: "100%",
                  fontFamily: "DM Sans",
                  // Smaller, the iPhone zooms the page in as it is touched.
                  fontSize: 16,
                  fontWeight: "500",
                  color: c.ink,
                }}
              />
              <IconButton
                icon={X}
                size={36}
                motionDisabled
                label="Cerrar búsqueda"
                color={look.muted}
                onPress={() => {
                  setSearch("");
                  setSearching(false);
                }}
              />
            </View>
            )}
            {/* Mario (18/12): the categories stay on top while the list
                moves, over the page's colour; the title goes away. */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={{ flexGrow: 0 }}
              contentContainerStyle={{
                paddingHorizontal: 19,
                paddingTop: 6,
                paddingBottom: 2,
                gap: 6,
              }}
            >
              {[ALL, ...PICKER_FILTERS].map((option) => {
                const picked = (category || ALL) === option;
                return (
                  <Pressable
                    key={option}
                    accessibilityRole="button"
                    accessibilityState={{ selected: picked }}
                    hitSlop={{ top: 6, bottom: 6 }}
                    onPress={() => setCategory(option === ALL ? "" : option)}
                    style={{
                      height: 32,
                      paddingHorizontal: 14,
                      borderRadius: 16,
                      borderWidth: 1,
                      borderColor: picked ? look.pickedLine : look.line,
                      backgroundColor: picked ? look.picked : page,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <T
                      size={12}
                      weight={picked ? "700" : "500"}
                      color={picked ? look.pickedInk : c.ink}
                    >
                      {option}
                    </T>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        }
      >
        <View style={{ paddingTop: 4, paddingBottom: some ? 118 : 60 }}>
          <GarmentGrid
            products={products.slice(0, shown)}
            price={cart.unit}
            chosen={cart.inOrder}
            onPress={onAdd}
            soldOutLocked
          />
        </View>
        {!products.length && (
          <Empty
            title="Sin coincidencias"
            subtitle="Prueba otro nombre, código o categoría."
          />
        )}
      </Screen>
      {/* After the entrance too: nothing to show until something is chosen. */}
      {(live || some) && (
        <CartSheet
          onEdit={panel.edit}
          onContinue={() => router.push("/nuevo/completar")}
        />
      )}
      {(live || panel.visible) && (
        <MotionSheet
          visible={panel.visible}
          veil={look.veil}
          onClose={panel.close}
          header={panel.header}
        >
          {panel.body}
        </MotionSheet>
      )}
    </View>
  );
}
