import "@/admin/one-entry-history";
import { useFonts } from "expo-font";
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import * as SystemUI from "expo-system-ui";
import { useState } from "react";
import { Platform } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { DesktopShell } from "@/admin/desktop/shell";
import { useDesktopWeb } from "@/admin/desktop/use-desktop";
import { AdminProvider, usePalette } from "@/admin/store";
import { FeedbackProvider } from "@/admin/ui";
import { MotionProvider, useMotion } from "@/admin/motion";
import { Startup, startupInk } from "@/admin/startup";
import { useNativeFeel } from "@/admin/native-feel";
import { PageLayout } from "@/admin/page-stack";

export { CrashScreen as ErrorBoundary } from "@/admin/crash-screen";

void SplashScreen.preventAutoHideAsync().catch(() => {});
void SystemUI.setBackgroundColorAsync(startupInk).catch(() => {});

export const unstable_settings = { initialRouteName: "(tabs)" };

function Navigation() {
  const c = usePalette();
  const { animate } = useMotion();
  const desktop = useDesktopWeb();
  const baseTheme = c.dark ? DarkTheme : DefaultTheme;
  const stack = (
    <Stack
      screenLayout={({ children }) => <PageLayout>{children}</PageLayout>}
      screenOptions={{
        headerShown: false,
        // On desktop the stack is the detail pane: details swap in place.
        animation: desktop
          ? "none"
          : animate
            ? Platform.OS === "ios"
              ? "simple_push"
              : "default"
            : "none",
        gestureEnabled: !desktop,
        fullScreenGestureEnabled: animate && !desktop,
        animationMatchesGesture: true,
        // Same surface as the screens: a black one would show as a cut at
        // the top (or a dark haze) while a screen slides or fades in.
        contentStyle: { backgroundColor: c.bg },
      }}
    >
      <Stack.Screen name="(tabs)" options={{ animation: "none" }} />
    </Stack>
  );
  return (
    <ThemeProvider
      value={{
        ...baseTheme,
        colors: {
          ...baseTheme.colors,
          background: c.bg,
          card: c.bg,
          text: c.ink,
          primary: c.ink,
        },
      }}
    >
      <FeedbackProvider>
        {desktop ? <DesktopShell>{stack}</DesktopShell> : stack}
      </FeedbackProvider>
    </ThemeProvider>
  );
}
export default function RootLayout() {
  useNativeFeel();
  const [dataReady, setDataReady] = useState(false);
  const [loaded, error] = useFonts({
    "DM Sans": require("../../assets/fonts/DM-Sans.ttf"),
  });
  const fontsReady = loaded || Boolean(error);
  return (
    <GestureHandlerRootView
      style={{ flex: 1, backgroundColor: Platform.OS === "web" ? "transparent" : startupInk }}
    >
      <SafeAreaProvider>
        <MotionProvider>
          <Startup ready={fontsReady && dataReady}>
            <AdminProvider onReady={setDataReady}>
              {fontsReady && <Navigation />}
            </AdminProvider>
          </Startup>
        </MotionProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
