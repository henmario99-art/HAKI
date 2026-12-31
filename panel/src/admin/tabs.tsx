import { Tabs } from "expo-router";
import { NativeTabs } from "expo-router/native-tabs";
import { useProfileTabIcon } from "./avatar";
import { BarraNueva } from "./barra-nueva";
import { DesktopHome } from "./desktop/home";
import { useDesktopWeb } from "./desktop/use-desktop";
import { useMotion } from "./motion";
import { usePalette } from "./store";

export default function AdminTabs() {
  const { nativeTabs } = useMotion();
  const desktop = useDesktopWeb();
  const c = usePalette();
  const photoIcon = useProfileTabIcon();
  // Desktop web: no tab bar. The shell's rail and list replace it, and this
  // route only shows the right pane's resting state.
  if (desktop) return <DesktopHome />;
  if (nativeTabs)
    return (
      <NativeTabs
        minimizeBehavior="never"
        tintColor={c.ink}
        iconColor={{ default: c.muted, selected: c.ink }}
        labelStyle={{ fontFamily: "DM Sans", fontSize: 10 }}
      >
        <NativeTabs.Trigger
          name="index"
          disableAutomaticContentInsets
          disableTransparentOnScrollEdge
          accessibilityLabel="Inicio"
        >
          <NativeTabs.Trigger.Icon
            sf={{ default: "house", selected: "house.fill" }}
          />
          <NativeTabs.Trigger.Label>Inicio</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger
          name="inventario"
          disableAutomaticContentInsets
          disableTransparentOnScrollEdge
          accessibilityLabel="Inventario"
        >
          <NativeTabs.Trigger.Icon
            sf={{
              default: "square.grid.2x2",
              selected: "square.grid.2x2.fill",
            }}
          />
          <NativeTabs.Trigger.Label>Inventario</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger
          name="cobros"
          disableAutomaticContentInsets
          disableTransparentOnScrollEdge
          accessibilityLabel="Cobros"
        >
          <NativeTabs.Trigger.Icon
            sf={{ default: "creditcard", selected: "creditcard.fill" }}
          />
          <NativeTabs.Trigger.Label>Cobros</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger
          name="gastos"
          disableAutomaticContentInsets
          disableTransparentOnScrollEdge
          accessibilityLabel="Gastos"
        >
          <NativeTabs.Trigger.Icon sf="receipt" />
          <NativeTabs.Trigger.Label>Gastos</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger
          name="perfil"
          disableAutomaticContentInsets
          disableTransparentOnScrollEdge
          accessibilityLabel="Perfil"
        >
          {photoIcon ? (
            // Keep the photo's own colors instead of tinting it like a symbol.
            <NativeTabs.Trigger.Icon src={photoIcon} renderingMode="original" />
          ) : (
            <NativeTabs.Trigger.Icon
              sf={{
                default: "person.crop.circle",
                selected: "person.crop.circle.fill",
              }}
            />
          )}
          <NativeTabs.Trigger.Label>Perfil</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
      </NativeTabs>
    );
  return (
    <Tabs
      tabBar={() => <BarraNueva />}
      screenOptions={{
        headerShown: false,
        animation: "none",
        sceneStyle: { backgroundColor: c.bg },
      }}
    >
      <Tabs.Screen name="index" />
      <Tabs.Screen name="inventario" />
      <Tabs.Screen name="cobros" />
      <Tabs.Screen name="gastos" />
      <Tabs.Screen name="perfil" />
    </Tabs>
  );
}
