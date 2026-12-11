// A new order on the phone: garments, cart and form (Forma, "HAKI · Formulario
// claro"). The desktop layout keeps its own (desktop/order-pane.tsx, orders.tsx).
import {
  Check,
  ChevronLeft,
  Plus,
  Search,
  X,
} from "@/admin/icons";
import { router } from "expo-router";
import { useState } from "react";
import { ScrollView, TextInput, View } from "react-native";
import { BAR_BUTTON, TITLE } from "./bar-button";
import { CartSheet } from "./cart-sheet";
import { DesktopDraftPane } from "./desktop/order-pane";
import { useDesktopWeb } from "./desktop/use-desktop";
import { headerFade, titleFade } from "./list-row";
import { money, mostStockFirst, type Product, garmentName } from "./model";
import { MotionPressable as Pressable } from "./motion";
import { MotionSheet, withinScreen } from "./motion-sheet";
import { NewOrderForm } from "./order-form";
import { Round, useCart, useGarmentPanel, useLook } from "./order-parts";
import { DesktopCompleteOrder } from "./orders";
import { goBack } from "./page-stack";
import { PasteQuoteButton } from "./paste-quote";
import {
  collectionNames,
  matchesFilter,
  PICKER_FILTERS,
  type PickerFilter,
} from "./product-filters";
import { useAdmin, usePalette } from "./store";
import { stripFill } from "./week";
import {
  Empty,
  IconButton,
  Photo,
  Screen,
  space,
  T,
  useProgressive,
} from "./ui";

export function ChooseProductsScreen() {
  return useDesktopWeb() ? <DesktopDraftPane /> : <GarmentsScreen />;
}
export function CompleteOrderScreen() {
  return useDesktopWeb() ? <DesktopCompleteOrder /> : <NewOrderForm />;
}

// ---- Choosing garments ------------------------------------------------------

const ALL = "Todas";
/** What stays of the header while the list moves: the search, with its air. */
const SEARCH = { air: 10, height: 47, below: 6 };
function GarmentsScreen() {
  const { state, storeConfig } = useAdmin();
  const c = usePalette();
  const look = useLook();
  const cart = useCart();
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const panel = useGarmentPanel(cart);
  const collections = collectionNames(storeConfig);
  const products = mostStockFirst(state.products).filter(
    (p) =>
      `${p.name} ${p.code}`.toLowerCase().includes(search.toLowerCase()) &&
      (!category || matchesFilter(p, category as PickerFilter, collections)),
  );
  // What fills the screen: the less there is to draw, the sooner it opens.
  const shown = useProgressive(products.length, 9);
  const some = cart.count > 0;
  const page = c.bg;
  return (
    <View style={[{ flex: 1 }, withinScreen]}>
      <Screen
        pinnedHeader
        background={page}
        headerKeeps={SEARCH.air + SEARCH.height + SEARCH.below}
        listKey={`${category}|${search}`}
        headerStyle={{ paddingHorizontal: 0, paddingBottom: SEARCH.below }}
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
              <PasteQuoteButton size={BAR_BUTTON} bar />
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
            <View
              style={{
                marginHorizontal: 19,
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
              {!!search && (
                <IconButton
                  icon={X}
                  size={36}
                  motionDisabled
                  label="Borrar búsqueda"
                  color={look.muted}
                  onPress={() => setSearch("")}
                />
              )}
            </View>
          </View>
        }
        headerTail={
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={{ flexGrow: 0 }}
              contentContainerStyle={{
                paddingHorizontal: 19,
                paddingTop: 6,
                paddingBottom: 12,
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
        }
      >
        <View
          style={{
            paddingHorizontal: 14,
            paddingTop: 4,
            gap: 9,
            paddingBottom: some ? 118 : 60,
          }}
        >
          {products.slice(0, shown).map((p) => (
            <GarmentCard
              key={p.id}
              product={p}
              price={cart.unit(p)}
              chosen={cart.inOrder(p)}
              onPress={() => panel.open(p)}
            />
          ))}
        </View>
        {!products.length && (
          <Empty
            title="Sin coincidencias"
            subtitle="Prueba otro nombre, código o categoría."
          />
        )}
      </Screen>
      <CartSheet
        onEdit={panel.edit}
        onContinue={() => router.push("/nuevo/completar")}
      />
      <MotionSheet
        visible={panel.visible}
        veil={look.veil}
        onClose={panel.close}
        header={panel.header}
      >
        {panel.body}
      </MotionSheet>
    </View>
  );
}

function GarmentCard({
  product: p,
  price,
  chosen,
  onPress,
}: {
  product: Product;
  price: number;
  chosen: number;
  onPress: () => void;
}) {
  const look = useLook();
  const c = usePalette();
  return (
    <Pressable
      motionKind="card"
      accessibilityRole="button"
      accessibilityLabel={`Elegir ${p.name}, ${money(price)}${chosen ? `, ${chosen} en el pedido` : ""}`}
      onPress={onPress}
      style={{
        height: 76,
        borderRadius: 20,
        borderCurve: "continuous",
        backgroundColor: stripFill(c.dark),
        flexDirection: "row",
        alignItems: "center",
        paddingLeft: 8,
        paddingRight: 12,
        gap: 12,
      }}
    >
      <Photo square uri={p.images?.[0]} index={p.photos[0]} size={60} />
      <T size={15} weight="600" lines={2} style={{ flex: 1 }}>
        {garmentName(p.name)}
      </T>
      <View style={{ height: 52, alignItems: "flex-end", justifyContent: "space-between" }}>
      <View style={[space.row, { gap: 6, paddingRight: 2 }]}>
      {price < p.price && (
        <T size={12} color={c.muted} style={{ textDecorationLine: "line-through" }}>
          {money(p.price)}
        </T>
      )}
      <T size={13} weight="600">
        {money(price)}
      </T>
      </View>
      <View
        style={{
          width: 26,
          height: 26,
          borderRadius: 13,
          backgroundColor: chosen ? look.picked : look.add,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {chosen > 1 ? (
          <T size={12} weight="800" color={look.pickedInk}>
            {chosen}
          </T>
        ) : chosen ? (
          <Check size={15} color={look.pickedInk} strokeWidth={2.4} />
        ) : (
          <Plus size={15} color={c.ink} strokeWidth={2.2} />
        )}
      </View>
      </View>
    </Pressable>
  );
}
