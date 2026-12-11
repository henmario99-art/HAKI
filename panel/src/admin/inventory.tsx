import { MotionPressable as Pressable, useMotion } from "./motion";
import { router, useLocalSearchParams } from "expo-router";
import { Check, Pencil, Plus, X } from "@/admin/icons";
import { memo, useMemo, useState } from "react";
import { ScrollView, StyleSheet, TextInput, View } from "react-native";
import {
  GestureDetector,
  usePanGesture,
} from "react-native-gesture-handler";
import Animated, {
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  type SharedValue,
} from "react-native-reanimated";
import {
  blankProduct,
  money,
  mostStockFirst,
  parseMoney,
  productDiscount,
  salePrice,
  SIZES,
  type Product,
  type Size,
  type Stock,
  unitsLeft,
  garmentName,
} from "./model";
import { CoverFraming } from "./cover-framing";
import type { Framing } from "./framing";
import { pickPackagePhoto, STORE_PHOTO } from "./package-photo";
import { useAdmin, usePalette } from "./store";
import { listRowStyle } from "./list-row";
import { EntranceSection } from "./startup";
import { TITLE } from "./bar-button";
import { AddButton, TopBar } from "./week";
import {
  Button,
  Card,
  Chip,
  Chips,
  Empty,
  Field,
  IconButton,
  Photo,
  Screen,
  SearchField,
  Select,
  Sheet,
  space,
  T,
  Toggle,
  useTask,
  useProgressive,
  ENTRANCE_ROWS,
} from "./ui";

const stockText = (stock: Stock) =>
  Object.fromEntries(SIZES.map((s) => [s, String(stock[s])])) as Record<Size, string>;
function parseStock(values: Record<Size, string>) {
  const stock = {} as Stock;
  for (const s of SIZES) {
    if (!/^\d+$/.test(values[s]))
      throw new Error("Usa números enteros sin signos ni decimales en las existencias.");
    stock[s] = Number(values[s]);
  }
  return stock;
}

/** How far a strip moves to show its action (pt). */
const ACTION = 90;
/** A garment laid out like a WhatsApp chat (Mario's capture, 11/12): a row of
 * 74 pt, a round photo of 51 pt 18 pt from the edge, the text 11 pt after it,
 * and a hairline under the text that ends 15 pt from the right. The texts
 * keep their own sizes (Mario, 11/12). */
const ROW = 74;
const AVATAR = 51;
const EDGE = 18;
const GAP = 11;
const RIGHT = 15;

/** A garment as a chat row: photo, name, price and the sizes in stock. Swiping
 * it to the left, as in WhatsApp, shows "Editar". One row is open at a time. */
const StockStrip = memo(function StockStrip({
  product,
  storeDiscount,
  open,
}: {
  product: Product;
  storeDiscount: number;
  open: SharedValue<string>;
}) {
  const c = usePalette();
  const { animate } = useMotion();
  const id = product.id;
  const x = useSharedValue(0);
  const start = useSharedValue(0);
  // The press that ends a swipe is not a tap.
  const swiped = useSharedValue(false);
  const settle = (to: number) => {
    "worklet";
    x.set(animate ? withSpring(to, { duration: 320, dampingRatio: 1 }) : to);
  };
  useAnimatedReaction(
    () => open.get() === id,
    (isOpen, wasOpen) => {
      if (!isOpen && wasOpen) settle(0);
    },
  );
  const pan = usePanGesture({
    activeOffsetX: [-10, 10],
    failOffsetY: [-10, 10],
    shouldCancelWhenOutside: false,
    // Web: the list keeps scrolling from a strip (the detector ignores it).
    // @ts-expect-error accepted at run time, missing from the public types.
    touchAction: "pan-y",
    onBegin: () => {
      swiped.set(false);
      // Touching another strip, also to scroll, closes the open one.
      if (open.get() !== id) open.set("");
    },
    onActivate: () => {
      swiped.set(true);
      start.set(x.get());
      open.set(id);
    },
    onUpdate: ({ translationX }) => {
      const to = Math.min(0, start.get() + translationX);
      // Past the action it follows with resistance.
      x.set(to < -ACTION ? -ACTION + (to + ACTION) * 0.25 : to);
    },
    onDeactivate: ({ velocityX }) => {
      const stay = velocityX < -300 || (velocityX < 300 && x.get() < -ACTION / 2);
      if (stay) settle(-ACTION);
      else {
        settle(0);
        open.set("");
      }
    },
  });
  const strip = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));
  const action = useAnimatedStyle(() => ({
    opacity: Math.min(1, -x.get() / 8),
    // Out of reach at rest: its edge would take taps beside the strip.
    transform: [{ translateX: x.get() > -1 ? 500 : ACTION + x.get() }],
  }));
  const edit = () => {
    open.set("");
    router.push({ pathname: "/prenda/[id]", params: { id } });
  };
  const sizes = SIZES.filter((s) => product.stock[s] > 0).join(", ");
  const price = money(salePrice({ storeDiscount }, product));
  const discounted = productDiscount({ storeDiscount }, product) > 0;
  return (
    <View style={[listRowStyle, { height: ROW, overflow: "hidden" }]}>
      <Animated.View
        style={[
          {
            position: "absolute",
            top: 0,
            bottom: 0,
            right: 0,
            // Wider than the screen edge: no gap while it is pulled further.
            width: ACTION + 60,
            marginRight: -60,
            backgroundColor: c.dark ? "#3C3C3C" : "#CBCBCB",
          },
          action,
        ]}
      >
        <Pressable
          motionDisabled
          accessibilityRole="button"
          accessibilityLabel={`Editar ${product.name}`}
          onPress={edit}
          style={{ width: ACTION, height: ROW, alignItems: "center", justifyContent: "center", gap: 6 }}
        >
          <Pencil size={22} strokeWidth={2} color={c.ink} />
          <T size={12} weight="600">Editar</T>
        </Pressable>
      </Animated.View>
      <GestureDetector gesture={pan}>
        <Animated.View testID="stock-strip" style={strip}>
        <Pressable
          motionDisabled
          // A tap opens the garment, as a chat opens (Mario, 11/12); if a
          // strip is open it only puts it back, and the end of a swipe is not
          // a tap.
          onPress={() => {
            if (swiped.get()) return;
            if (open.get()) open.set("");
            else edit();
          }}
          accessibilityRole="button"
          accessibilityLabel={`${product.name}, ${price}, ${sizes ? `tallas ${sizes}` : "agotada"}`}
          accessibilityHint="Abre la prenda para editarla."
          style={{
            height: ROW,
            backgroundColor: c.bg,
            flexDirection: "row",
            alignItems: "flex-start",
            paddingLeft: EDGE,
            gap: GAP,
          }}
        >
          <View style={{ marginTop: 8.5 }}>
            <Photo round uri={product.images?.[0]} index={product.photos[0]} size={AVATAR} />
          </View>
          <View
            style={{
              flex: 1,
              alignSelf: "stretch",
              justifyContent: "center",
              gap: 6,
              marginRight: RIGHT,
              borderBottomWidth: StyleSheet.hairlineWidth,
              borderBottomColor: c.line,
            }}
          >
            <View style={space.between}>
              <T size={15} weight="600" lines={1} style={{ flex: 1 }}>{garmentName(product.name)}</T>
              {discounted && (
                <T size={12} color={c.muted} style={{ textDecorationLine: "line-through", marginRight: 6 }}>{money(product.price)}</T>
              )}
              <T size={13} weight="600">{price}</T>
            </View>
            <T size={13} color={c.muted} lines={1}>{sizes || "Agotada"}</T>
          </View>
        </Pressable>
        </Animated.View>
      </GestureDetector>
    </View>
  );
});
/** Memoised: opening or leaving the tab does not draw its content again. */
export const InventoryScreen = memo(function InventoryScreen() {
  const { state } = useAdmin();
  const open = useSharedValue("");
  const [search, setSearch] = useState("");
  // One filter at a time: "Todas", a category, one size only, or low stock.
  const [view, setView] = useState("Todas");
  const category = ["Compresión", "Oversized", "Pants"].includes(view) ? view : "Todas";
  const sizeView = (SIZES as readonly string[]).includes(view.replace("Solo ", "")) ? view.replace("Solo ", "") as Size : "";
  const products = useMemo(
    () =>
      mostStockFirst(state.products).filter(
        (p) =>
          (!category || category === "Todas" || p.category === category) &&
          `${p.name} ${p.code}`.toLowerCase().includes(search.toLowerCase()) &&
          (!sizeView || p.stock[sizeView] > 0) &&
          (view !== "Pocas unidades" || unitsLeft(p) <= 3),
      ),
    [state.products, category, search, sizeView, view],
  );
  const shown = useProgressive(products.length, 8);
  const filters = ["Todas", "Compresión", "Oversized", "Pants", ...SIZES.map((x) => `Solo ${x}`), "Pocas unidades"];
  return (
    <Screen
      scrollHeader
      topBar={
        <TopBar
          name="Inventario"
          current={view}
          menu={Object.fromEntries(filters.map((f) => [f, () => setView(f)]))}
        >
          <T size={TITLE.size} weight="700">Inventario</T>
        </TopBar>
      }
      black
      plain
      floating={<AddButton label="Nueva prenda" onPress={() => router.push("/prenda/nueva")} />}
      onUserScroll={() => open.set("")}
      headerChildren={<SearchField plain placeholder="Buscar prenda" value={search} onChangeText={setSearch} />}
    >
      {view !== "Todas" && (
        // The filter in force, chosen in the menu: tapping it removes it.
        <View><Chips compact options={[view]} value={view} onChange={() => setView("Todas")} /></View>
      )}
      <View style={{ paddingTop: 2 }}>
        {products.slice(0, shown).map((p, index) =>
          index < ENTRANCE_ROWS ? (
            <EntranceSection key={p.id} delay={235 + Math.min(index, 3) * 55}>
              <StockStrip product={p} storeDiscount={state.storeDiscount ?? 0} open={open} />
            </EntranceSection>
          ) : (
            <StockStrip key={p.id} product={p} storeDiscount={state.storeDiscount ?? 0} open={open} />
          ),
        )}
        {!products.length && (
          <EntranceSection delay={300}>
            <Empty title="No se encontraron prendas" />
          </EntranceSection>
        )}
      </View>
    </Screen>
  );
});
/** Live data: the store's photos (up to 3, the first is the cover). They are
 * uploaded when chosen and saved with the garment. */
function StorePhotos({
  images,
  onChange,
  framing,
  onFraming,
}: {
  images: string[];
  onChange: (images: string[]) => void;
  framing?: Framing;
  onFraming: (framing: Framing | undefined) => void;
}) {
  const c = usePalette();
  const { saveCatalogPhoto } = useAdmin();
  const task = useTask();
  const add = () =>
    void task.run(async () => {
      const photo = await pickPackagePhoto("library", STORE_PHOTO);
      if (photo) onChange([...images, await saveCatalogPhoto(photo)].slice(0, 3));
    });
  return (
    <View style={{ gap: 10 }}>
      <View style={space.between}>
        <T size={23} weight="700">Fotos</T>
        <T size={12} color={c.muted}>{images.length} de 3 · la primera es la portada</T>
      </View>
      <ScrollView horizontal style={{ flexGrow: 0 }} showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingTop: 4 }}>
        {images.map((uri, i) => (
          <View key={uri}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Usar foto ${i + 1} como portada`}
              onPress={() => onChange([uri, ...images.filter((_, index) => index !== i)])}
            >
              <Photo uri={uri} size={106} />
            </Pressable>
            <View style={{ position: "absolute", right: 3, top: 3 }}>
              <IconButton size={30} icon={X} label={`Quitar foto ${i + 1}`} background="#fff" color="#000000" onPress={() => onChange(images.filter((_, index) => index !== i))} />
            </View>
          </View>
        ))}
        {images.length < 3 && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Añadir foto"
            disabled={task.busy}
            onPress={add}
            style={{ width: 106, height: 114, borderRadius: 12, borderWidth: 1, borderColor: c.line, backgroundColor: c.surface, alignItems: "center", justifyContent: "center", gap: 14 }}
          >
            <Plus color={c.ink} size={24} />
            <T size={12} weight="600">{task.busy ? "Subiendo…" : "Añadir foto"}</T>
          </Pressable>
        )}
      </ScrollView>
      {images[0] ? <CoverFraming uri={images[0]} framing={framing} onChange={onFraming} /> : null}
    </View>
  );
}
export function EditProductScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state, mutate, remote } = useAdmin();
  const c = usePalette();
  const isNew = id === "nueva";
  const original = state.products.find((p) => p.id === id);
  const [product, setProduct] = useState<Product>(() =>
    original
      ? (JSON.parse(JSON.stringify(original)) as Product)
      : blankProduct(),
  );
  // As it was when opened, to save only what changes.
  const [opened] = useState(product);
  const [price, setPrice] = useState((product.price / 100).toFixed(2));
  // Empty = the store-wide discount applies.
  const [discount, setDiscount] = useState(product.discount === undefined ? "" : String(product.discount));
  const [stock, setStock] = useState(() => stockText(product.stock));
  const [photosOpen, setPhotosOpen] = useState(false);
  const task = useTask();
  const update = (values: Partial<Product>) =>
    setProduct((old) => ({ ...old, ...values }));
  const toggleCategory = (label: string) => {
    const categories = product.categories.includes(label)
      ? product.categories.filter((c) => c !== label)
      : [...product.categories, label];
    const category =
      label === "Oversized"
        ? "Oversized"
        : label === "Joggers y shorts"
          ? "Pants"
          : label === "Camisas"
            ? "Camisas"
            : "Compresión";
    update({ categories, category });
  };
  async function save() {
    const nextStock = parseStock(stock);
    const { discount: _old, ...rest } = product;
    const next: Product = {
      ...rest,
      price: parseMoney(price),
      ...(discount.trim() === "" ? {} : { discount: Number(discount) }),
      ...(isNew ? { stock: nextStock } : {}),
    };
    const stockChanged = !isNew && SIZES.some((s) => nextStock[s] !== product.stock[s]);
    const dataChanged =
      isNew ||
      JSON.stringify({ ...next, stock: null }) !==
        JSON.stringify({ ...opened, stock: null });
    let revision = product.revision;
    if (stockChanged && original && SIZES.some((s) => original.stock[s] !== product.stock[s])) {
      // An order or another device moved it while the garment was open.
      setStock(stockText(original.stock));
      update({ stock: original.stock, revision: original.revision });
      throw new Error("Las existencias de esta prenda cambiaron mientras la editabas. Se cargaron las actuales: revísalas y guarda de nuevo.");
    }
    if (stockChanged) {
      // Same check as ever: if the stock moved meanwhile, nothing is saved.
      await mutate({ type: "stock", id: product.id, stock: nextStock, revision });
      revision += 1;
      // If the rest fails, saving again must not repeat the stock.
      update({ stock: nextStock, revision });
    }
    if (dataChanged) await mutate({ type: "product", product: { ...next, stock: nextStock, revision }, revision });
    router.replace("/inventario");
  }
  if (!isNew && !original)
    return (
      <Screen title="Editar prenda" back>
        <Empty title="No se encontró la prenda" />
      </Screen>
    );
  return (
    <Screen
      title={isNew ? "Nueva prenda" : "Editar prenda"}
      black
      plain
      back
      footer={
        <Button
          title="Guardar cambios"
          busy={task.busy}
          onPress={() => void task.run(save, "Prenda guardada")}
        />
      }
    >
      <View style={[space.pad, { paddingTop: 18, gap: 18 }]}>
        {remote ? (
          <StorePhotos
            images={product.images ?? []}
            // A new cover starts centred: the old framing was for another photo.
            onChange={(images) =>
              setProduct((old) => ({ ...old, images, framing: images[0] === old.images?.[0] ? old.framing : undefined }))
            }
            framing={product.framing}
            onFraming={(framing) => update({ framing })}
          />
        ) : (
        <>
        <EntranceSection delay={170} style={space.between}>
          <T size={23} weight="700">
            Fotos
          </T>
          <T size={12} color={c.muted}>
            {product.photos.length}{" "}
            {product.photos.length === 1 ? "foto" : "fotos"}
          </T>
        </EntranceSection>
        <EntranceSection delay={210} style={{ marginTop: -8 }}>
          <ScrollView
            horizontal
            style={{ height: 122, flexGrow: 0 }}
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 12, paddingTop: 4 }}
          >
            {product.photos.map((photo, i) => (
              <View key={`${photo}-${i}`}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Usar foto ${i + 1} como portada`}
                  onPress={() =>
                    update({
                      photos: [
                        photo,
                        ...product.photos.filter((_, index) => index !== i),
                      ],
                    })
                  }
                >
                  <Photo index={photo} size={106} />
                  {i === 0 && (
                    <View
                      style={{
                        position: "absolute",
                        top: 6,
                        left: 6,
                        backgroundColor: "#000000",
                        borderRadius: 5,
                        padding: 4,
                      }}
                    >
                      <T size={10} weight="700" color="#fff">
                        Portada
                      </T>
                    </View>
                  )}
                </Pressable>
                <View style={{ position: "absolute", right: 3, top: 3 }}>
                  <IconButton
                    size={30}
                    icon={X}
                    label={`Quitar foto ${i + 1}`}
                    background="#fff"
                    color="#000000"
                    onPress={() =>
                      update({
                        photos: product.photos.filter(
                          (_, index) => index !== i,
                        ),
                      })
                    }
                  />
                </View>
              </View>
            ))}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Añadir foto"
              onPress={() => setPhotosOpen(true)}
              style={{
                width: 106,
                height: 114,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: c.line,
                backgroundColor: c.surface,
                alignItems: "center",
                justifyContent: "center",
                gap: 14,
              }}
            >
              <Plus color={c.ink} size={24} />
              <T size={12} weight="600">
                Añadir foto
              </T>
            </Pressable>
          </ScrollView>
        </EntranceSection>
        </>
        )}
        <EntranceSection delay={265} style={{ gap: 18 }}>
          <View style={{ height: 1, backgroundColor: c.line }} />
          <T size={23} weight="700">
            Datos de la prenda
          </T>
          <Field
            label="Nombre"
            value={product.name}
            onChangeText={(name) => update({ name })}
            placeholder="Nombre de la prenda"
          />
          <View style={{ flexDirection: "row", gap: 12 }}>
            <Field
              grow
              label="Código"
              value={product.code}
              onChangeText={(code) => update({ code })}
              autoCapitalize="characters"
            />
            <Field
              grow
              label="Precio"
              value={price}
              onChangeText={setPrice}
              keyboardType="decimal-pad"
              inputMode="decimal"
            />
            <Field
              grow
              label="Descuento (%)"
              value={discount}
              onChangeText={(v) => setDiscount(v.replace(/\D/g, "").slice(0, 2))}
              placeholder={String(state.storeDiscount ?? 0)}
              keyboardType="number-pad"
              inputMode="numeric"
              maxLength={2}
            />
          </View>
          <T size={14} weight="600" color={c.muted}>
            Existencias
          </T>
          <View style={{ flexDirection: "row", gap: 8, marginTop: -8 }}>
            {SIZES.map((size) => (
              <View key={size} style={{ flex: 1, gap: 6 }}>
                <T size={12} weight="700" color={c.muted}>{size}</T>
                <TextInput
                  accessibilityLabel={`Existencias ${size}`}
                  value={stock[size]}
                  onChangeText={(v) => setStock((old) => ({ ...old, [size]: v }))}
                  keyboardType="number-pad"
                  inputMode="numeric"
                  selectTextOnFocus
                  maxLength={5}
                  style={{
                    height: 48,
                    minWidth: 0,
                    borderRadius: 10,
                    borderWidth: 1,
                    borderColor: c.line,
                    backgroundColor: c.field,
                    textAlign: "center",
                    fontSize: 18,
                    fontFamily: "DM Sans",
                    fontWeight: "700",
                    color: c.ink,
                  }}
                />
              </View>
            ))}
          </View>
          <Field
            label="Descripción"
            multiline
            value={product.description}
            onChangeText={(description) => update({ description })}
            placeholder="Añadir descripción"
            style={{ minHeight: 112, textAlignVertical: "top" }}
          />
          <T size={23} weight="700" style={{ marginTop: 18 }}>
            Catálogo
          </T>
          <Card>
            <Toggle
              title="Visible en el catálogo"
              value={product.visible}
              onChange={(visible) => update({ visible })}
            />
          </Card>
          <Select
            label="Variante de color"
            value={product.variant}
            options={[
              "Sin vincular",
              "BAT NEGRA",
              ...state.products
                .filter((p) => p.id !== product.id)
                .map((p) => p.name),
            ]}
            onChange={(variant) => update({ variant })}
          />
          <T size={14} weight="600" color={c.muted}>
            Categorías en inicio
          </T>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 9 }}>
            {[
              "Camisetas y centros",
              "Camisas",
              "Joggers y shorts",
              "Oversized",
            ].map((category) => (
              <Chip
                key={category}
                label={category}
                selected={product.categories.includes(category)}
                onPress={() => toggleCategory(category)}
              />
            ))}
          </View>
          <T size={14} weight="600" color={c.muted}>
            Colores
          </T>
          <View style={{ flexDirection: "row", gap: 12 }}>
            {[
              "#000000",
              "#672C86",
              "#D5C7AF",
              "#C43239",
              "#5A6850",
              "#AEB4B8",
            ].map((color) => (
              <Pressable
                key={color}
                accessibilityRole="button"
                accessibilityLabel={`Color ${color}`}
                accessibilityState={{
                  selected: product.colors.includes(color),
                }}
                onPress={() =>
                  update({
                    colors: product.colors.includes(color)
                      ? product.colors.filter((v) => v !== color)
                      : [...product.colors, color],
                  })
                }
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 19,
                  backgroundColor: color,
                  alignItems: "center",
                  justifyContent: "center",
                  borderWidth: 2,
                  borderColor: product.colors.includes(color) ? c.blue : c.line,
                }}
              >
                {product.colors.includes(color) && (
                  <Check size={18} color="#fff" />
                )}
              </Pressable>
            ))}
          </View>
          <Select
            label="Guía de tallas"
            value={product.sizeGuide}
            options={["Compresión", "Oversized", "Pants", "Camisas"]}
            onChange={(sizeGuide) => update({ sizeGuide })}
          />
          <T size={21} weight="700">
            Etiquetas
          </T>
          <View style={{ flexDirection: "row", gap: 12 }}>
            <Field
              grow
              label="Con stock"
              value={product.availableLabel}
              onChangeText={(availableLabel) => update({ availableLabel })}
            />
            <Field
              grow
              label="Sin stock"
              value={product.soldOutLabel}
              onChangeText={(soldOutLabel) => update({ soldOutLabel })}
            />
          </View>
          <Card>
            <Toggle
              title="Mostrar «Más vendido»"
              value={product.featured}
              onChange={(featured) => update({ featured })}
            />
          </Card>
          <Field
            label="Texto del distintivo"
            value={product.badge}
            onChangeText={(badge) => update({ badge })}
          />
          {!remote && (
            <T size={12} color={c.muted}>
              Los cambios se guardan solo en este dispositivo; aún no se publican en la tienda.
            </T>
          )}
        </EntranceSection>
      </View>
      <Sheet
        visible={photosOpen}
        title="Fotos incluidas"
        onClose={() => setPhotosOpen(false)}
      >
        <T size={13} color={c.muted}>
          Elige una imagen incluida en Forma.
        </T>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 16 }}>
          {[0, 1, 2, 3].map((index) => (
            <Pressable
              key={index}
              accessibilityRole="button"
              accessibilityLabel={`Añadir foto de ejemplo ${index + 1}`}
              onPress={() => {
                update({ photos: [...product.photos, index] });
                setPhotosOpen(false);
              }}
            >
              <Photo index={index} size={128} />
            </Pressable>
          ))}
        </View>
      </Sheet>
    </Screen>
  );
}
