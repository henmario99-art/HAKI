import * as SplashScreen from "expo-splash-screen";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useSharedValue, type SharedValue } from "react-native-reanimated";
import { LaunchReady, useLaunchReady } from "./launch";
import { launchLeft, leaveLaunch } from "./launch-screen";

export const startupInk = "#000000";
const HeaderHeight = createContext<SharedValue<number> | null>(null);
export function useHeaderHeight() {
  const height = useContext(HeaderHeight);
  if (!height) throw new Error("HeaderHeight requires Startup.");
  return height;
}
export { EntranceSection, ScreenEntrance } from "./entrance";
export { useLaunchReady };

/** The app opens on its first screen as soon as it is ready. On the phone's web
 * a still white screen with the mark covers it until then (public/index.html). */
export function Startup({
  ready,
  children,
}: {
  ready: boolean;
  children: ReactNode;
}) {
  const headerHeight = useSharedValue(40);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!ready) return;
    SplashScreen.hide();
    const timer = setTimeout(() => {
      setOpen(true);
      leaveLaunch();
    }, launchLeft());
    return () => clearTimeout(timer);
  }, [ready]);
  return (
    <LaunchReady.Provider value={open}>
      <HeaderHeight.Provider value={headerHeight}>
        {children}
      </HeaderHeight.Provider>
    </LaunchReady.Provider>
  );
}
