import AsyncStorage from "@react-native-async-storage/async-storage";
import { Image } from "expo-image";
import { useEffect, useState } from "react";
import { Platform, Pressable, StyleSheet, View, type StyleProp, type TextInputProps, type ViewStyle } from "react-native";
import { agencyNamed, readAgencies, searchAgencies, type Agency } from "./agencies";
import { agencyThumbUrl } from "./image-url";
import type { Carrier } from "./model";
import { PhotoViewer } from "./order-extras";
import { usePalette } from "./store";
import { Field, T } from "./ui";

const AGENCIES_URL = "https://uysfqzlihiosebqzvfrl.supabase.co/functions/v1/haki-agencias";
const CACHE_KEY = "@haki/admin/agencies/v1";
// A list fetched this session is good for a few hours.
const FRESH = 6 * 60 * 60 * 1000;
let loaded: { list: Agency[]; at: number } | null = null;

/** The last list saved on the device at once, then the server's. Without
 * either, the field is plain text as always. */
function useAgencies(enabled: boolean) {
  const [list, setList] = useState<Agency[]>(() => loaded?.list ?? []);
  useEffect(() => {
    if (!enabled || (loaded && Date.now() - loaded.at < FRESH)) return;
    let live = true;
    void (async () => {
      try {
        const saved = readAgencies(JSON.parse((await AsyncStorage.getItem(CACHE_KEY)) ?? "[]"));
        if (live && saved.length && !loaded) setList(saved);
      } catch {}
      try {
        const response = await fetch(AGENCIES_URL);
        if (!response.ok) return;
        const fresh = readAgencies((await response.json()).items);
        if (!fresh.length) return;
        loaded = { list: fresh, at: Date.now() };
        if (live) setList(fresh);
        await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(fresh));
      } catch {}
    })();
    return () => {
      live = false;
    };
  }, [enabled]);
  return list;
}

/** Light copy first, the original if that fails, and nothing if both do. */
function AgencyPhoto({ image, width, height }: { image?: string; width: number; height: number }) {
  const c = usePalette();
  const [failures, setFailures] = useState(0);
  const thumb = agencyThumbUrl(image);
  const uri = thumb && [thumb, image][failures];
  return (
    <View style={{ width, height, borderRadius: 8, overflow: "hidden", backgroundColor: c.subtle }}>
      {uri && (
        <Image
          source={{ uri }}
          contentFit="contain"
          cachePolicy="memory-disk"
          recyclingKey={uri}
          onError={() => setFailures((n) => n + 1)}
          style={{ width, height }}
        />
      )}
    </View>
  );
}

// Web: pressing a suggestion must not take the focus from the field first
// (its blur would close the list before the press lands).
const keepFocus = { onMouseDown: (event: { preventDefault(): void }) => event.preventDefault() };

/** Destination with the carrier's agencies suggested while typing. Free text
 * stays valid: addresses and other places are simply typed. */
export function DestinationField({
  value,
  onChangeText,
  carrier,
  onBlur,
  label = "Destino",
  ...props
}: TextInputProps & { label?: string; hideLabel?: boolean; boxStyle?: StyleProp<ViewStyle>; value: string; onChangeText: (value: string) => void; carrier: Carrier | "" }) {
  const c = usePalette();
  // Until one is chosen, as well: the place is often written first.
  const enabled = !carrier || carrier === "Pedidos Express";
  const agencies = useAgencies(enabled);
  const [open, setOpen] = useState(false);
  const [viewing, setViewing] = useState(false);
  // Web: moving on to another control closes the list.
  useEffect(() => {
    if (!open || Platform.OS !== "web") return;
    const moved = (event: FocusEvent) => {
      const target = event.target as Element | null;
      if (!target?.closest?.('[data-testid="agency-suggestions"], [aria-label="Destino"]')) setOpen(false);
    };
    document.addEventListener("focusin", moved);
    return () => document.removeEventListener("focusin", moved);
  }, [open]);
  const found = enabled && open ? searchAgencies(agencies, value) : [];
  const chosen = enabled && !found.length ? agencyNamed(agencies, value) : undefined;
  return (
    <View style={{ gap: 6 }}>
      <Field
        inset
        label={label}
        leading={
          chosen?.image ? (
            <Pressable
              testID="agency-photo"
              accessibilityRole="imagebutton"
              accessibilityLabel={`Ver en grande la foto de ${chosen.name}`}
              hitSlop={8}
              onPress={() => setViewing(true)}
              style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
            >
              <AgencyPhoto key={chosen.image} image={chosen.image} width={42} height={44} />
            </Pressable>
          ) : null
        }
        autoCorrect={false}
        {...props}
        value={value}
        onChangeText={(text) => {
          setOpen(true);
          onChangeText(text);
        }}
        onBlur={(event) => {
          // Not closed here: scrolling takes the focus too (on-drag), and the
          // list must stay to be read under the keyboard.
          onBlur?.(event);
        }}
      />
      {found.length > 0 && (
        <View
          {...keepFocus}
          testID="agency-suggestions"
          style={{ borderWidth: 1, borderColor: c.line, borderRadius: 11, backgroundColor: c.field, overflow: "hidden" }}
        >
          {found.map((agency, index) => {
            const kind = agency.kind === "agencia" ? "Agencia" : "Punto fijo";
            return (
              <Pressable
                key={`${agency.department}:${agency.name}`}
                accessibilityRole="button"
                accessibilityLabel={`${agency.name}, ${agency.department}, ${kind}`}
                onPress={() => {
                  onChangeText(agency.name);
                  setOpen(false);
                }}
                style={({ pressed }) => ({
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 10,
                  paddingHorizontal: 10,
                  paddingVertical: 6,
                  opacity: pressed ? 0.6 : 1,
                  borderTopWidth: index ? StyleSheet.hairlineWidth : 0,
                  borderTopColor: c.line,
                })}
              >
                <AgencyPhoto image={agency.image} width={36} height={42} />
                <View style={{ flex: 1 }}>
                  <T size={14} weight="600" lines={1}>{agency.name}</T>
                  <T size={12} color={c.muted} lines={1}>{agency.department} · {kind}</T>
                </View>
              </Pressable>
            );
          })}
        </View>
      )}
      {chosen?.image && <PhotoViewer uri={chosen.image} visible={viewing} onClose={() => setViewing(false)} />}
    </View>
  );
}
