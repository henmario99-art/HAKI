import { Image } from "expo-image";
import { useRef, useState } from "react";
import { View } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import { runOnJS } from "react-native-reanimated";
import { Minus, Plus, RotateCcw } from "./icons";
import {
  CARD_ASPECT,
  DEFAULT_FRAMING,
  framedRect,
  isDefaultFraming,
  MAX_ZOOM,
  MIN_ZOOM,
  panFraming,
  zoomFraming,
  type Framing,
} from "./framing";
import { storeImageUrl } from "./image-url";
import { usePalette } from "./store";
import { IconButton, T } from "./ui";

/** Live data: what the store shows of a photo (a garment's cover, a
 * collection's tile). Drag the photo to move it and use − / + to zoom; it is
 * saved with what it belongs to. `aspect` = the store frame's width:height. */
export function CoverFraming({
  uri,
  framing,
  onChange,
  aspect = CARD_ASPECT,
  width: FRAME_WIDTH = 210,
  title = "Encuadre en la tienda",
  hint = "Arrastra la foto para elegir qué se ve en la tarjeta de la prenda.",
}: {
  uri: string;
  framing?: Framing;
  onChange: (framing: Framing | undefined) => void;
  aspect?: number;
  width?: number;
  title?: string;
  hint?: string;
}) {
  const c = usePalette();
  const FRAME_HEIGHT = FRAME_WIDTH / aspect;
  const value = framing ?? DEFAULT_FRAMING;
  const [natural, setNatural] = useState<{ uri: string; width: number; height: number } | null>(null);
  const size = natural?.uri === uri ? natural : null;
  // Gesture callbacks run on the UI thread; the framing maths runs here, on
  // the JS thread. A drag moves from the framing it started with.
  const set = (next: Framing) => onChange(isDefaultFraming(next) ? undefined : next);
  const start = useRef<Framing>(value);
  const begin = () => {
    start.current = value;
  };
  const drag = (dx: number, dy: number) => {
    if (size) set(panFraming(start.current, dx, dy, FRAME_WIDTH, FRAME_HEIGHT, size.width, size.height));
  };
  const pan = usePanGesture({
    minDistance: 2,
    onActivate: () => {
      runOnJS(begin)();
    },
    onUpdate: ({ translationX, translationY }) => {
      runOnJS(drag)(translationX, translationY);
    },
  });
  const rect = size ? framedRect(FRAME_WIDTH, FRAME_HEIGHT, size.width, size.height, value) : null;
  const src = storeImageUrl(uri, 800);
  return (
    <View style={{ gap: 10 }}>
      <View>
        <T size={17} weight="700">{title}</T>
        <T size={12} color={c.muted}>{hint}</T>
      </View>
      <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 14 }}>
        <GestureDetector gesture={pan} touchAction="none">
        <View
          accessibilityLabel={`${title}. Arrastra la foto para moverla.`}
          style={{
            width: FRAME_WIDTH,
            height: FRAME_HEIGHT,
            overflow: "hidden",
            backgroundColor: c.subtle,
            borderWidth: 1,
            borderColor: c.line,
            cursor: "grab",
          }}
        >
          {src ? (
            <Image
              source={{ uri: src }}
              contentFit="fill"
              cachePolicy="memory-disk"
              recyclingKey={src}
              onLoad={(event) => {
                const { width, height } = event.source;
                if (width > 0 && height > 0) setNatural({ uri, width, height });
              }}
              style={
                rect
                  ? { position: "absolute", left: rect.left, top: rect.top, width: rect.width, height: rect.height }
                  : { position: "absolute", left: 0, top: 0, width: FRAME_WIDTH, height: FRAME_HEIGHT, opacity: 0 }
              }
              pointerEvents="none"
            />
          ) : null}
        </View>
        </GestureDetector>
        <View style={{ gap: 8 }}>
          <IconButton
            size={40}
            icon={Plus}
            label="Acercar"
            disabled={value.zoom >= MAX_ZOOM}
            onPress={() => set(zoomFraming(value, 0.25))}
          />
          <IconButton
            size={40}
            icon={Minus}
            label="Alejar"
            disabled={value.zoom <= MIN_ZOOM}
            onPress={() => set(zoomFraming(value, -0.25))}
          />
          <IconButton
            size={40}
            icon={RotateCcw}
            label="Restablecer encuadre"
            disabled={isDefaultFraming(framing)}
            onPress={() => onChange(undefined)}
          />
          <T size={12} color={c.muted} style={{ textAlign: "center" }}>
            {Math.round(value.zoom * 100)}%
          </T>
        </View>
      </View>
    </View>
  );
}
