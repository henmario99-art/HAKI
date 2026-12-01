import { StyleSheet, View } from "react-native";
import { GlassSurface } from "./glass-surface";
import { usePalette } from "./store";

/** How much of the page the glass of a panel hides: more than a menu, the
 * clearest glass (menu-glass.web.ts, .74). */
const DENSITY = 0.8;

/** The liquid glass of the panels that go up and down, round at the top only. */
export function SheetGlass({
  radius,
}: {
  radius: number;
}) {
  const { dark } = usePalette();
  return (
    <>
      <GlassSurface
        clear
        flat
        radius={radius}
        dark={dark}
        backdropBlur={18}
        tint={
          dark ? `rgba(22,25,23,${DENSITY})` : `rgba(241,244,241,${DENSITY})`
        }
        style={{ borderBottomLeftRadius: 0, borderBottomRightRadius: 0 }}
      />
      {/* Its thickness: light caught by the rim. */}
      <View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          {
            borderTopLeftRadius: radius,
            borderTopRightRadius: radius,
            boxShadow: dark
              ? "inset 0px 1px 1px rgba(255,255,255,.28), inset 0px 10px 18px -12px rgba(255,255,255,.14), inset 1px 0px 1px rgba(255,255,255,.1), inset -1px 0px 1px rgba(255,255,255,.1)"
              : "inset 0px 1.2px 1px rgba(255,255,255,1), inset 0px 12px 20px -10px rgba(255,255,255,.85), inset 1px 0px 1px rgba(255,255,255,.8), inset -1px 0px 1px rgba(255,255,255,.8)",
          },
        ]}
      />
    </>
  );
}
