import { Button, Host, Menu, RNHostView } from "@expo/ui/swift-ui";
import { buttonStyle } from "@expo/ui/swift-ui/modifiers";
import { useState } from "react";
import { View } from "react-native";
import type { SelectMenuProps } from "./select-menu-plain";
import { usePalette } from "./store";

export function SelectMenu({
  label,
  value,
  options,
  onChange,
  actions = false,
  children,
}: SelectMenuProps) {
  const c = usePalette();
  const [width, setWidth] = useState(0);
  return (
    <View
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      style={{ minHeight: actions ? 40 : 56 }}
    >
      {width > 0 ? (
        <Host
          style={{ width, height: actions ? 40 : 56 }}
          colorScheme={c.dark ? "dark" : "light"}
        >
          <Menu
            modifiers={[buttonStyle("plain")]}
            label={
              <RNHostView matchContents>
                <View
                  pointerEvents="none"
                  accessibilityLabel={label}
                  style={{ width }}
                >
                  {children}
                </View>
              </RNHostView>
            }
          >
            {options.map((option) => (
              <Button
                key={option}
                label={option}
                systemImage={option === value ? "checkmark" : undefined}
                onPress={() => onChange(option)}
              />
            ))}
          </Menu>
        </Host>
      ) : (
        children
      )}
    </View>
  );
}
