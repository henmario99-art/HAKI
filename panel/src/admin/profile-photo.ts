import * as ImagePicker from "expo-image-picker";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { PROFILE_PHOTO_MAX_CHARS } from "./model";

/** Side of the stored avatar in pixels: sharp at every avatar size on 3x screens. */
const AVATAR_SIDE = 320;

/** Lets the owner pick one photo and returns it as a small square JPEG data
 * URI (~25–40 KB), or null when the picker is canceled. */
export async function pickProfilePhoto(): Promise<string | null> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images"],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 1,
  });
  if (result.canceled || !result.assets?.length) return null;
  const { uri, width, height } = result.assets[0];
  // iOS already crops to a square; Android and web may not, so center-crop.
  const side = Math.min(width, height);
  const context = ImageManipulator.manipulate(uri);
  try {
    if (width !== height)
      context.crop({
        originX: Math.round((width - side) / 2),
        originY: Math.round((height - side) / 2),
        width: side,
        height: side,
      });
    const target = Math.min(AVATAR_SIDE, side);
    context.resize({ width: target, height: target });
    const image = await context.renderAsync();
    try {
      // Step the quality down only if a busy photo is still too heavy.
      for (const compress of [0.72, 0.55, 0.4]) {
        const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress, base64: true });
        const photo = saved.base64 ? `data:image/jpeg;base64,${saved.base64}` : "";
        if (photo && photo.length <= PROFILE_PHOTO_MAX_CHARS) return photo;
      }
      throw new Error("No se pudo optimizar la foto. Prueba con otra imagen.");
    } finally {
      image.release();
    }
  } finally {
    context.release();
  }
}
