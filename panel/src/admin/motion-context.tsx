import {
  isGlassEffectAPIAvailable,
  isLiquidGlassAvailable,
} from "expo-glass-effect";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { AccessibilityInfo, Platform } from "react-native";
import { useReducedMotion } from "react-native-reanimated";

// Softer than before: close to critically damped, like iOS springs.
export const liquidSpring = { stiffness: 380, damping: 32, mass: 0.85 };
/** Where a panel comes to rest: sooner, and without going past it. */
export const sheetSpring = { stiffness: 1150, damping: 62, mass: 0.8 };
export const releaseSpring = { stiffness: 420, damping: 30, mass: 0.75 };
const MotionContext = createContext({
  animate: false,
  glass: false,
  nativeTabs: false,
  reduceTransparency: false,
});

/** Motion follows the operating system's accessibility settings. */
export function MotionProvider({ children }: { children: ReactNode }) {
  const initialReduced = useReducedMotion();
  const [reduced, setReduced] = useState(initialReduced);
  const [reduceTransparency, setReduceTransparency] = useState(false);
  const [nativeGlass] = useState(
    () =>
      Platform.OS === "ios" &&
      isGlassEffectAPIAvailable() &&
      isLiquidGlassAvailable(),
  );
  useEffect(() => {
    let live = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((v) => {
      if (live) setReduced(v);
    });
    if (Platform.OS === "ios") {
      void AccessibilityInfo.isReduceTransparencyEnabled().then((v) => {
        if (live) setReduceTransparency(v);
      });
    }
    const motion = AccessibilityInfo.addEventListener(
      "reduceMotionChanged",
      setReduced,
    );
    const transparency = AccessibilityInfo.addEventListener(
      "reduceTransparencyChanged",
      setReduceTransparency,
    );
    return () => {
      live = false;
      motion.remove();
      transparency.remove();
    };
  }, []);
  return (
    <MotionContext.Provider
      value={{
        animate: !reduced,
        glass: nativeGlass && !reduceTransparency,
        nativeTabs: nativeGlass,
        reduceTransparency,
      }}
    >
      {children}
    </MotionContext.Provider>
  );
}
export const useMotion = () => useContext(MotionContext);
