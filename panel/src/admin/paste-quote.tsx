import { router } from "expo-router";
import { ClipboardPaste } from "@/admin/icons";
import { useState } from "react";
import { View } from "react-native";
import { money } from "./model";
import { parseQuote, QUOTE_MAX_CHARS, quoteToItems } from "./quote";
import { useAdmin, usePalette } from "./store";
import { Button, Field, IconButton, Sheet, T, useFeedback } from "./ui";

/** Paste icon for the garment picker: opens "Pegar cotización". The quoted
 * customer and garments load into the order and the "Datos del pedido"
 * screen opens; destination, carrier and payment stay to be filled in. */
export function PasteQuoteButton({ bar = false, size = 44 }: { /** At the right of the phone's top bar. */ bar?: boolean; size?: number }) {
  const c = usePalette();
  const [open, setOpen] = useState(false);
  return (
    <>
      <IconButton
        icon={ClipboardPaste}
        label="Pegar cotización"
        size={size}
        barSide={bar ? "right" : undefined}
        color={bar ? c.ink : undefined}
        background={bar ? (c.dark ? "#222222" : "#FFFFFF") : undefined}
        onPress={() => setOpen(true)}
      />
      {open && <PasteQuoteSheet onClose={() => setOpen(false)} />}
    </>
  );
}

function PasteQuoteSheet({ onClose }: { onClose: () => void }) {
  const { state, setDraft } = useAdmin();
  const c = usePalette();
  const { show } = useFeedback();
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const load = () => {
    try {
      const quote = parseQuote(text);
      const result = quoteToItems(state, quote);
      setDraft((previous) => ({
        ...previous,
        customer: quote.customer,
        items: result.items,
        discountCode: result.discountCode ?? "",
        // The quoted shipping keeps the quoted total; it can still be edited.
        shipping: quote.shipping !== undefined ? (quote.shipping / 100).toFixed(2) : previous.shipping,
      }));
      onClose();
      router.push("/nuevo/completar");
      const notes = [
        result.priceChanged &&
          `La cotización decía ${money(result.quotedSubtotal)} en prendas; con los precios actuales son ${money(result.catalogSubtotal)}.`,
        quote.shippingIgnored && "No se pudo leer bien el envío de la cotización: escríbelo a mano.",
        result.codeUnknown && `El código ${quote.discountCode} no existe o está inactivo.`,
      ].filter(Boolean);
      if (notes.length) show({ title: "Revisa el pedido", message: notes.join(" ") });
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return (
    <Sheet visible onClose={onClose} title="Pegar cotización">
      <View style={{ gap: 12 }}>
        <Field
          inset
          label="Cotización"
          value={text}
          onChangeText={(value) => {
            setText(value);
            setError("");
          }}
          placeholder="Mantén presionado aquí y elige Pegar"
          multiline
          maxLength={QUOTE_MAX_CHARS}
          autoFocus
          style={{ minHeight: 140, maxHeight: 260, textAlignVertical: "top" }}
        />
        {!!error && (
          <T size={13} color={c.muted}>
            {error}
          </T>
        )}
        <Button title="Cargar pedido" icon={ClipboardPaste} disabled={!text.trim()} onPress={load} />
      </View>
    </Sheet>
  );
}
