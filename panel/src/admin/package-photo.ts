import * as ImagePicker from "expo-image-picker";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { PACKAGE_PHOTO_MAX_CHARS } from "./model";

/** Longest side of a stored package photo: enough to read a label on a phone,
 * small enough to load at once (~35–70 KB as JPEG). */
const PACKAGE_SIDE = 640;

interface PickOptions {
  side?: number;
  maxChars?: number;
  /** JPEG qualities tried in order until the photo fits in maxChars. */
  qualities?: number[];
}

/** Takes (camera) or picks (library) one photo, resized to `side` and saved
 * as a JPEG data URI with its final size; null when canceled. */
export async function pickImage(
  source: "camera" | "library",
  { side = PACKAGE_SIDE, maxChars = PACKAGE_PHOTO_MAX_CHARS, qualities = [0.5, 0.38, 0.28] }: PickOptions = {},
): Promise<{ photo: string; width: number; height: number } | null> {
  if (source === "camera") {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted)
      throw new Error("Permite el acceso a la cámara para fotografiar el paquete.");
  }
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], quality: 1 };
  const result = source === "camera"
    ? await ImagePicker.launchCameraAsync(options)
    : await ImagePicker.launchImageLibraryAsync(options);
  if (result.canceled || !result.assets?.length) return null;
  const { uri, width, height } = result.assets[0];
  const scale = Math.min(1, side / Math.max(width, height));
  const size = { width: Math.round(width * scale), height: Math.round(height * scale) };
  const context = ImageManipulator.manipulate(uri);
  try {
    context.resize(size);
    const image = await context.renderAsync();
    try {
      // Step the quality down only if a busy photo is still too heavy.
      for (const compress of qualities) {
        const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress, base64: true });
        const photo = saved.base64 ? `data:image/jpeg;base64,${saved.base64}` : "";
        if (photo && photo.length <= maxChars) return { photo, ...size };
      }
      throw new Error("No se pudo optimizar la foto. Prueba con otra.");
    } finally {
      image.release();
    }
  } finally {
    context.release();
  }
}

/** One package photo (small JPEG data URI), or null when canceled. */
export async function pickPackagePhoto(source: "camera" | "library", options: PickOptions = {}): Promise<string | null> {
  return (await pickImage(source, options))?.photo ?? null;
}

/** A photo for the public store: larger and sharper (garments, covers). */
export const STORE_PHOTO = { side: 1600, maxChars: 2_500_000, qualities: [0.85, 0.72, 0.6] };
export const STORE_COVER = { side: 3200, maxChars: 5_500_000, qualities: [0.85, 0.75, 0.65] };
