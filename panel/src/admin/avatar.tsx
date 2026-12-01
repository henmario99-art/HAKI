import { Image } from "expo-image";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { base64ToBytes, bytesToBase64, circlePng } from "./png-circle";
import { useAdmin } from "./store";

/** The owner's photo cropped to a circle, or nothing when there is none. */
export function ProfileImage({ size, ring }: { size: number; ring?: string }) {
  const { state } = useAdmin();
  const photo = state.profile.photo;
  if (!photo) return null;
  return (
    <View
      testID="profile-image"
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        overflow: "hidden",
        borderWidth: ring ? 1.5 : 0,
        borderColor: ring,
      }}
    >
      <Image
        accessible={false}
        source={{ uri: photo }}
        style={{ width: "100%", height: "100%" }}
        contentFit="cover"
        transition={120}
      />
    </View>
  );
}

/** Points of the native tab bar icon; the image is rendered at 3x. */
const TAB_ICON_POINTS = 28;

/** A tiny, round copy of the photo for the native iOS tab bar, which draws
 * its image unscaled and cannot round it. Derived on the device from the
 * stored photo (PNG with transparent corners); nothing is saved. */
export function useProfileTabIcon() {
  const { state } = useAdmin();
  const photo = state.profile.photo;
  const [icon, setIcon] = useState<{ photo: string; uri: string } | null>(null);
  useEffect(() => {
    if (!photo) return;
    let alive = true;
    const context = ImageManipulator.manipulate(photo);
    context.resize({ width: TAB_ICON_POINTS * 3, height: TAB_ICON_POINTS * 3 });
    context
      .renderAsync()
      .then(async (image) => {
        try {
          const saved = await image.saveAsync({ format: SaveFormat.PNG, base64: true });
          if (!saved.base64) return;
          const round = bytesToBase64(circlePng(base64ToBytes(saved.base64)));
          if (alive) setIcon({ photo, uri: `data:image/png;base64,${round}` });
        } finally {
          image.release();
        }
      })
      .catch(() => {})
      .finally(() => context.release());
    return () => {
      alive = false;
    };
  }, [photo]);
  // Ignore an icon made from a photo that has since been replaced or removed.
  if (!photo || !icon || icon.photo !== photo) return null;
  return { uri: icon.uri, width: TAB_ICON_POINTS, height: TAB_ICON_POINTS, scale: 3 };
}
