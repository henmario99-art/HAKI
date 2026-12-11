import { Check, ImagePlus } from "@/admin/icons";
import { useState } from "react";
import { View } from "react-native";
import { CoverFraming } from "./cover-framing";
import { normalizeFraming } from "./framing";
import { garmentName } from "./model";
import { MotionPressable as Pressable } from "./motion";
import { pickImage, STORE_COVER, STORE_PHOTO } from "./package-photo";
import { useAdmin, usePalette } from "./store";
import { Button, Card, Empty, Field, Photo, Screen, Select, space, T, Toggle, useTask } from "./ui";

type Config = Record<string, unknown>;
const text = (value: unknown) => (typeof value === "string" ? value : value == null ? "" : String(value));

/** Settings edited in their own sections (the rest of the texts are listed
 * apart, so nothing of the store is left out). */
const HANDLED = new Set([
  "frase", "subfrase", "pais", "botonPortada", "enlacePortada", "estiloBotonPortada", "botonPortada2", "enlacePortada2",
  "estiloBotonPortada2", "anuncio", "anuncio2", "anuncio3", "tituloColecciones", "colecciones", "nuevoDropIds",
  "whatsapp", "instagram", "tiktok", "facebook", "envioMeta", "envioCosto", "envioPorPrenda", "envioInformacion", "informacion",
]);
/** Technical settings, never shown (the old panel's look and the quiz too). */
const HIDDEN = /^(portada|tipoPortada|videoPortada|icono|tema$|fuente|tipografia|marca$|moneda$|horizonUrl|gymrat|descuentoGeneral)/;
const LABELS: Record<string, string> = {
  buscarTexto: "Buscador (texto de ayuda)", carritoTitulo: "Carrito: título", carritoAntetitulo: "Carrito: antetítulo",
  carritoVacio: "Carrito vacío", carritoAyudaVacio: "Carrito vacío: ayuda", carritoAyuda: "Carrito: ayuda",
  carritoAviso: "Carrito: aviso", datosTitulo: "Datos para cotizar: título", resumenTitulo: "Resumen: título",
  subtotalTexto: "Subtotal (texto)", envioTexto: "Envío (texto)", totalTexto: "Total (texto)", gratisTexto: "Gratis (texto)",
  envioFalta: "Envío: cuánto falta ({monto} = importe)", envioListo: "Envío gratis alcanzado",
  whatsappTexto: "Botón de WhatsApp", instagramTexto: "Botón de Instagram", saludoCotizacion: "Saludo de la cotización",
  nombreTexto: "Campo nombre", nombrePlaceholder: "Campo nombre (ejemplo)", departamentoTexto: "Campo departamento",
  departamentoPlaceholder: "Campo departamento (ejemplo)", municipioTexto: "Campo municipio",
  municipioPlaceholder: "Campo municipio (ejemplo)", eliminarTexto: "Botón eliminar", sugerenciasTitulo: "Sugerencias: título",
  sugerenciasTexto: "Sugerencias: texto", sugerenciasTalla: "Sugerencias: talla", sugerenciasAgregar: "Sugerencias: botón",
};
const label = (key: string) => LABELS[key] ?? key.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase());
const BUTTON_STYLES = ["blanco", "negro", "transparente"];
const newRevision = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card style={{ gap: 12, borderRadius: 18 }}>
      <T size={18} weight="700">{title}</T>
      {children}
    </Card>
  );
}

/** Perfil → Tienda: what the public store shows. Saved together; customers
 * see the changes right away. The garments are edited in Inventario. */
export function StoreSettingsScreen() {
  const { state, storeConfig, saveStoreConfig, saveCatalogPhoto, remote } = useAdmin();
  const c = usePalette();
  const task = useTask();
  const upload = useTask();
  const [edits, setEdits] = useState<Config>({});
  if (!remote || !storeConfig)
    return (
      <Screen title="Tienda" back>
        <Empty title="Disponible con los datos reales" subtitle="Inicia sesión para editar la tienda." />
      </Screen>
    );
  const config: Config = { ...storeConfig, ...edits };
  const set = (changes: Config) => setEdits((old) => ({ ...old, ...changes }));
  const changed = Object.keys(edits).filter((key) => JSON.stringify(edits[key]) !== JSON.stringify(storeConfig[key]));
  const field = (key: string, props: Partial<React.ComponentProps<typeof Field>> = {}) => (
    <Field key={key} inset label={props.label ?? label(key)} value={text(config[key])} onChangeText={(v) => set({ [key]: v })} {...props} />
  );

  const changeCover = (kind: "desktop" | "mobile") =>
    void upload.run(async () => {
      const picked = await pickImage("library", STORE_COVER);
      if (!picked) return;
      const url = await saveCatalogPhoto(picked.photo);
      const { width, height } = picked;
      const revision = newRevision();
      set(
        kind === "desktop"
          ? {
              tipoPortada: "imagen", portada: url, portadaRespaldo: url, portadaOriginal: url, portadaDesktop: url,
              portadaTablet: url, portadaMobile: url, portadaOriginalWidth: width, portadaOriginalHeight: height,
              portadaDesktopWidth: width, portadaDesktopHeight: height, portadaTabletWidth: width, portadaTabletHeight: height,
              portadaMobileWidth: width, portadaMobileHeight: height, portadaRevision: revision,
            }
          : { tipoPortada: "imagen", portadaMovil: url, portadaMovilWidth: width, portadaMovilHeight: height, portadaMovilRevision: revision },
      );
    }, "Foto lista: guarda para publicarla");

  const collections = (Array.isArray(config.colecciones) ? config.colecciones : []) as Config[];
  const setCollection = (index: number, changes: Config) =>
    set({ colecciones: collections.map((item, i) => (i === index ? { ...item, ...changes } : item)) });
  const changeCollectionPhoto = (index: number) =>
    void upload.run(async () => {
      const picked = await pickImage("library", STORE_PHOTO);
      // A new photo starts centred: the old framing was for another picture.
      if (picked) setCollection(index, { imagen: await saveCatalogPhoto(picked.photo), encuadre: undefined });
    }, "Foto lista: guarda para publicarla");

  const dropIds = (Array.isArray(config.nuevoDropIds) ? config.nuevoDropIds : []).map(text);
  const toggleDrop = (id: string) =>
    set({ nuevoDropIds: dropIds.includes(id) ? dropIds.filter((d) => d !== id) : [...dropIds, id] });

  const pages = (config.informacion && typeof config.informacion === "object" ? config.informacion : {}) as Record<string, Config>;
  const setPage = (key: string, changes: Config) => set({ informacion: { ...pages, [key]: { ...pages[key], ...changes } } });

  const otherTexts = Object.keys(config)
    .filter((key) => !HANDLED.has(key) && !HIDDEN.test(key) && typeof storeConfig[key] === "string" && !/(Width|Height|Revision)$/.test(key))
    .sort((a, b) => label(a).localeCompare(label(b)));

  const save = () =>
    void task.run(async () => {
      if (!changed.length) return;
      const changes = Object.fromEntries(changed.map((key) => [key, edits[key]]));
      for (const key of ["envioMeta", "envioCosto"])
        if (key in changes) {
          const n = Number(String(changes[key]).replace(",", "."));
          if (!Number.isFinite(n) || n < 0) throw new Error("Revisa los importes del envío.");
          changes[key] = n;
        }
      await saveStoreConfig(changes);
      setEdits({});
    }, "Tienda actualizada");

  const coverDesktop = text(config.portadaOriginal || config.portadaDesktop || config.portada);
  const coverMobile = text(config.portadaMovil) || coverDesktop;
  return (
    <Screen
      title="Tienda"
      back
      footer={
        <Button
          title={changed.length ? `Publicar ${changed.length} ${changed.length === 1 ? "cambio" : "cambios"}` : "Sin cambios"}
          icon={Check}
          busy={task.busy}
          disabled={!changed.length || upload.busy}
          onPress={save}
        />
      }
    >
      <View style={[space.pad, { gap: 16, paddingTop: 8, paddingBottom: 24 }]}>
        <T size={13} color={c.muted}>Lo que publiques aquí se ve de inmediato en la tienda.</T>

        <Section title="Portada">
          <View style={{ flexDirection: "row", gap: 12 }}>
            {[
              { kind: "desktop" as const, title: "Computadora", src: coverDesktop },
              { kind: "mobile" as const, title: "Teléfono", src: coverMobile },
            ].map((cover) => (
              <Pressable
                key={cover.kind}
                accessibilityRole="button"
                accessibilityLabel={`Cambiar portada para ${cover.title}`}
                disabled={upload.busy}
                onPress={() => changeCover(cover.kind)}
                style={{ flex: 1, gap: 6 }}
              >
                <Photo uri={cover.src} size={140} />
                <View style={[space.row, { gap: 6 }]}>
                  <ImagePlus size={14} color={c.ink} />
                  <T size={12} weight="600">{upload.busy ? "Subiendo…" : cover.title}</T>
                </View>
              </Pressable>
            ))}
          </View>
          {field("frase", { label: "Frase" })}
          {field("subfrase", { label: "Subfrase" })}
          {field("pais", { label: "País" })}
          {[["botonPortada", "enlacePortada", "estiloBotonPortada"], ["botonPortada2", "enlacePortada2", "estiloBotonPortada2"]].map(
            ([button, link, style], i) => (
              <View key={button} style={{ gap: 8 }}>
                {field(button, { label: `Botón ${i + 1}: texto` })}
                {field(link, { label: `Botón ${i + 1}: enlace (ej. #catalogo)`, autoCapitalize: "none" })}
                <Select
                  label={`Botón ${i + 1}: estilo`}
                  value={text(config[style]) || "blanco"}
                  options={[...new Set([...BUTTON_STYLES, text(config[style])].filter(Boolean))]}
                  onChange={(v) => set({ [style]: v })}
                />
              </View>
            ),
          )}
        </Section>

        <Section title="Avisos de arriba">
          {field("anuncio", { label: "Aviso 1" })}
          {field("anuncio2", { label: "Aviso 2" })}
          {field("anuncio3", { label: "Aviso 3" })}
        </Section>

        <Section title="Colecciones">
          {field("tituloColecciones", { label: "Título de la sección" })}
          {collections.map((item, i) => (
            <View key={text(item.id) || i} style={{ gap: 12, paddingTop: i ? 12 : 0, borderTopWidth: i ? 1 : 0, borderTopColor: c.line }}>
              <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
                <Pressable accessibilityRole="button" accessibilityLabel={`Cambiar foto de la colección ${i + 1}`} disabled={upload.busy} onPress={() => changeCollectionPhoto(i)}>
                  <Photo uri={text(item.imagen)} size={72} />
                </Pressable>
                <View style={{ flex: 1, gap: 8 }}>
                  <Field inset label={`Colección ${i + 1}: nombre`} value={text(item.nombre)} onChangeText={(v) => setCollection(i, { nombre: v })} />
                  <Field inset label="Categoría que abre" value={text(item.categoria)} onChangeText={(v) => setCollection(i, { categoria: v })} />
                </View>
              </View>
              {text(item.imagen) ? (
                // The store's category tiles are square.
                <CoverFraming
                  uri={text(item.imagen)}
                  framing={normalizeFraming(item.encuadre)}
                  onChange={(framing) => setCollection(i, { encuadre: framing })}
                  aspect={1}
                  width={180}
                  title={`Encuadre de ${text(item.nombre).trim() || `la colección ${i + 1}`}`}
                  hint="Arrastra la foto para elegir qué se ve en el cuadro de la categoría."
                />
              ) : null}
            </View>
          ))}
        </Section>

        <Section title={`Nuevo drop · ${dropIds.length} prendas`}>
          {state.products
            .filter((p) => p.remoteId)
            .map((p) => {
              const id = String(p.remoteId);
              const on = dropIds.includes(id);
              return (
                <Pressable
                  key={id}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on }}
                  onPress={() => toggleDrop(id)}
                  style={[space.row, { gap: 12, paddingVertical: 4 }]}
                >
                  <Photo uri={p.images?.[0]} size={40} />
                  <T size={13} weight="600" style={{ flex: 1 }} lines={1}>{garmentName(p.name)}</T>
                  <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: on ? 0 : 1, borderColor: c.line, backgroundColor: on ? c.ink : "transparent", alignItems: "center", justifyContent: "center" }}>
                    {on && <Check size={14} color={c.bg} />}
                  </View>
                </Pressable>
              );
            })}
        </Section>

        <Section title="Contacto y redes">
          {field("whatsapp", { label: "WhatsApp (número con 503)", keyboardType: "phone-pad" })}
          {field("instagram", { label: "Instagram (usuario)", autoCapitalize: "none" })}
          {field("tiktok", { label: "TikTok (enlace)", autoCapitalize: "none" })}
          {field("facebook", { label: "Facebook (enlace)", autoCapitalize: "none" })}
        </Section>

        <Section title="Envío en el carrito">
          {field("envioMeta", { label: "Envío gratis desde ($)", keyboardType: "decimal-pad" })}
          {field("envioCosto", { label: "Costo estimado ($)", keyboardType: "decimal-pad" })}
          <Toggle title="Costo por cada prenda" value={config.envioPorPrenda === true} onChange={(v) => set({ envioPorPrenda: v })} />
          {field("envioInformacion", { label: "Información de envío", multiline: true, style: { minHeight: 80, textAlignVertical: "top" } })}
        </Section>

        {Object.keys(pages).length > 0 && (
          <Section title="Páginas de información">
            {Object.entries(pages).map(([key, page]) => (
              <View key={key} style={{ gap: 8 }}>
                <Field inset label={`${label(key)}: título`} value={text(page.titulo)} onChangeText={(v) => setPage(key, { titulo: v })} />
                <Field inset label={`${label(key)}: texto`} value={text(page.texto)} onChangeText={(v) => setPage(key, { texto: v })} multiline style={{ minHeight: 100, textAlignVertical: "top" }} />
              </View>
            ))}
          </Section>
        )}

        <Section title="Otros textos de la tienda">
          {otherTexts.map((key) => field(key, text(storeConfig[key]).length > 60 ? { multiline: true, style: { minHeight: 64, textAlignVertical: "top" } } : {}))}
        </Section>
      </View>
    </Screen>
  );
}
