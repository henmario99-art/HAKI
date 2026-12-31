import { MotionPressable as Pressable } from "./motion";
import { router, useLocalSearchParams } from "expo-router";
import { Check, Plus, Search, X } from "@/admin/icons";
import { memo, useCallback, useMemo, useState } from "react";
import { ScrollView, TextInput, View } from "react-native";
import {
  blankProduct,
  mostStockFirst,
  parseMoney,
  salePrice,
  SIZES,
  type Product,
  type Size,
  type Stock,
  unitsLeft,
} from "./model";
import { CoverFraming } from "./cover-framing";
import type { Framing } from "./framing";
import { pickPackagePhoto, STORE_PHOTO } from "./package-photo";
import { useAdmin, usePalette } from "./store";
import { EntranceSection } from "./startup";
import { BAR_BUTTON, TITLE, TOP_GLASS } from "./bar-button";
import { GarmentGrid } from "./garment-grid";
import { useLook } from "./order-parts";
import { collectionNames, matchesFilter, PICKER_FILTERS, type PickerFilter } from "./product-filters";
import { AddButton, TopBar } from "./week";
import {
  Button,
  Card,
  Chip,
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

/** Memoised: opening or leaving the tab does not draw its content again. */
export const InventoryScreen = memo(function InventoryScreen() {
  const { state, storeConfig } = useAdmin();
  const c = usePalette();
  const [search, setSearch] = useState("");
  // Mario (18/12): the search waits behind a magnifier, beside the photo.
  const [searching, setSearching] = useState(false);
  // The categories of a new order, as pills (Mario, 18/12).
  const [category, setCategory] = useState("");
  // The menu: one size only, or low stock.
  const [view, setView] = useState("Todas");
  const collections = useMemo(() => collectionNames(storeConfig), [storeConfig]);
  const sizeView = (SIZES as readonly string[]).includes(view.replace("Solo ", "")) ? view.replace("Solo ", "") as Size : "";
  const products = useMemo(
    () =>
      mostStockFirst(state.products).filter(
        (p) =>
          (!category || matchesFilter(p, category as PickerFilter, collections)) &&
          `${p.name} ${p.code}`.toLowerCase().includes(search.toLowerCase()) &&
          (!sizeView || p.stock[sizeView] > 0) &&
          (view !== "Pocas unidades" || unitsLeft(p) <= 3),
      ),
    [state.products, category, collections, search, sizeView, view],
  );
  const shown = useProgressive(products.length, 15);
  const filters = ["Todas", ...SIZES.map((x) => `Solo ${x}`), "Pocas unidades"];
  const storeDiscount = state.storeDiscount ?? 0;
  const price = useCallback((p: Product) => salePrice({ storeDiscount }, p), [storeDiscount]);
  const open = useCallback((p: Product) => router.push({ pathname: "/prenda/[id]", params: { id: p.id } }), []);
  return (
    <Screen
      scrollHeader
      topBar={
        <TopBar
          name="Inventario"
          current={view}
          menu={Object.fromEntries(filters.map((f) => [f, () => setView(f)]))}
          extra={
            <IconButton
              icon={Search}
              label="Buscar prenda"
              barSide="right"
              color={c.ink}
              background={c.dark ? "#222222" : "#FFFFFF"}
              size={BAR_BUTTON}
              onPress={() => {
                if (searching) setSearch("");
                setSearching(!searching);
              }}
            />
          }
        >
          <T size={TITLE.size} weight="700">Inventario</T>
        </TopBar>
      }
      black
      plain
      floating={<AddButton label="Nueva prenda" onPress={() => router.push("/prenda/nueva")} />}
      // Mario (18/12): the categories (and the search, once open) stay on
      // top while the list moves; the title goes away.
      edgeBelow={TOP_GLASS ? -10 : -18}
      headerChildren={
        <View style={{ gap: 8 }}>
          {searching && (
            <SearchField plain autoFocus placeholder="Buscar prenda" value={search} onChangeText={setSearch} />
          )}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ flexGrow: 0 }}
            contentContainerStyle={{ paddingHorizontal: 0, paddingTop: 2, paddingBottom: 2, gap: 6 }}
          >
            {["Todas", ...PICKER_FILTERS].map((option) => (
              <CategoryPill
                key={option}
                label={option}
                picked={(category || "Todas") === option}
                onPress={() => setCategory(option === "Todas" ? "" : option)}
              />
            ))}
            {view !== "Todas" && (
              // The filter of the menu in force: tapping it removes it.
              <CategoryPill label={view} picked onPress={() => setView("Todas")} />
            )}
          </ScrollView>
        </View>
      }
    >
      <EntranceSection delay={235}>
        <View style={{ paddingTop: 2, paddingBottom: 110 }}>
          <GarmentGrid products={products.slice(0, shown)} price={price} onPress={open} />
          {!products.length && <Empty title="No se encontraron prendas" />}
        </View>
      </EntranceSection>
    </Screen>
  );
});

/** A category: black once chosen (Mario, 18/12), as in a new order. */
export function CategoryPill({ label, picked, onPress }: { label: string; picked: boolean; onPress: () => void }) {
  const c = usePalette();
  const look = useLook();
  return (
    <Pressable
      calm
      accessibilityRole="button"
      accessibilityState={{ selected: picked }}
      hitSlop={{ top: 6, bottom: 6 }}
      onPress={onPress}
      style={{
        height: 32,
        paddingHorizontal: 14,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: picked ? look.pickedLine : look.line,
        backgroundColor: picked ? look.picked : c.bg,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <T size={12} weight={picked ? "700" : "500"} color={picked ? look.pickedInk : c.ink}>
        {label}
      </T>
    </Pressable>
  );
}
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
