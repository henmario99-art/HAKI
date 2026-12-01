import { useWindowDimensions } from "react-native";

/** Narrowest browser window that gets the three-column desktop layout. */
export const DESKTOP_MIN_WIDTH = 1024;

/** The desktop web layout (WhatsApp-style columns) applies only in a wide
 * browser window. Phones, tablets and narrow windows keep the mobile app. */
export function useDesktopWeb() {
  const { width } = useWindowDimensions();
  return process.env.EXPO_OS === "web" && width >= DESKTOP_MIN_WIDTH;
}
