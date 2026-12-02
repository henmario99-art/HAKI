import { Directory, File, Paths } from "expo-file-system";
import type { PhotoStore } from "./repository";

const PREFIX = "data:image/jpeg;base64,";
/** Private app folder (not the cache: the system never empties it). */
const folder = () => new Directory(Paths.document, "package-photos");
const fileFor = (id: string) => new File(folder(), `${id}.jpg`);

/** Phone: one JPEG file per package photo. */
export const photoStore: PhotoStore = {
  async put(id, dataUri) {
    if (!dataUri.startsWith(PREFIX)) throw new Error("La foto del paquete no es válida. Toma otra.");
    folder().create({ intermediates: true, idempotent: true });
    const file = fileFor(id);
    file.create({ overwrite: true });
    await file.write(dataUri.slice(PREFIX.length), { encoding: "base64" });
  },
  async read(id) {
    const file = fileFor(id);
    return file.exists ? PREFIX + (await file.base64()) : null;
  },
  async remove(id) {
    const file = fileFor(id);
    if (file.exists) file.delete();
  },
  async ids() {
    const dir = folder();
    if (!dir.exists) return [];
    return dir
      .list()
      .filter((item): item is File => item instanceof File && item.name.endsWith(".jpg"))
      .map((file) => file.name.slice(0, -4));
  },
};

/** What an <Image> shows: the file itself, without loading it into JS. */
export async function photoDisplayUri(id: string): Promise<string | null> {
  const file = fileFor(id);
  return file.exists ? file.uri : null;
}
