import { type ErrorBoundaryProps } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { useEffect } from "react";
import { Platform, Pressable, Text, View } from "react-native";
import { leaveLaunch } from "./launch-screen";

/** What is shown instead of an empty (black) page when something breaks. It
 * depends on nothing else of the app, which may be what failed. */
export function CrashScreen({ error, retry }: ErrorBoundaryProps) {
  useEffect(() => {
    console.error(error);
    SplashScreen.hide();
    leaveLaunch();
  }, [error]);
  const restart = () => {
    // From the start, with the files published now: an app left open may be
    // asking for those of an older version.
    if (Platform.OS === "web")
      window.location.replace(`${process.env.EXPO_BASE_URL ?? ""}/`);
    else void retry();
  };
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: "#0B0D0C",
        justifyContent: "center",
        padding: 30,
        gap: 16,
      }}
    >
      <Text style={{ fontSize: 28, fontWeight: "700", color: "#F1F3F0" }}>
        Algo falló al abrir esta pantalla
      </Text>
      <Text style={{ fontSize: 15, color: "#ABB4AE" }}>
        Lo que ya habías guardado no se borró. Recarga para seguir.
      </Text>
      <Pressable
        accessibilityRole="button"
        onPress={restart}
        style={{
          minHeight: 50,
          borderRadius: 25,
          backgroundColor: "#F1F3F0",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Text style={{ fontSize: 15, fontWeight: "700", color: "#0B0D0C" }}>
          Recargar
        </Text>
      </Pressable>
      <Text selectable style={{ fontSize: 11, color: "#7C857F" }}>
        {String(error?.message ?? error)}
      </Text>
    </View>
  );
}
