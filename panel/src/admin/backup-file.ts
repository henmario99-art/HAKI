import * as DocumentPicker from "expo-document-picker";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { BACKUP_MAX_CHARS } from "./model";

const PREFIXES = ["haki-respaldo-", "haki-ventas-"];
const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/** Backup files left in the cache by an earlier export: they hold customer
 * data, so they never stay there longer than needed. */
function removeOldExports() {
  for (const item of Paths.cache.list())
    if (item instanceof File && PREFIXES.some((prefix) => item.name.startsWith(prefix))) {
      try {
        item.delete();
      } catch {}
    }
}

/** Phone: writes the backup to the cache and opens the share sheet, where the
 * owner saves it in Files, Drive or sends it to themselves. */
export async function saveBackupFile(json: string, name: string) {
  if (!(await Sharing.isAvailableAsync()))
    throw new Error("Este dispositivo no permite compartir archivos.");
  removeOldExports();
  const file = new File(Paths.cache, name);
  file.create({ overwrite: true });
  await file.write(json);
  try {
    await Sharing.shareAsync(file.uri, {
      mimeType: "application/json",
      UTI: "public.json",
      dialogTitle: "Guardar respaldo",
    });
  } finally {
    // iOS has copied the file once the sheet closes. Android may still be
    // reading it, so there it is removed on the next export.
    if (process.env.EXPO_OS === "ios") {
      try {
        file.delete();
      } catch {}
    }
  }
}

/** Phone: writes the weekly sales spreadsheet (.xlsx) and opens the share
 * sheet: "Save to Files", Drive (opens as a Google Sheet) or send it. */
export async function saveSpreadsheetFile(bytes: Uint8Array, name: string) {
  if (!(await Sharing.isAvailableAsync()))
    throw new Error("Este dispositivo no permite compartir archivos.");
  removeOldExports();
  const file = new File(Paths.cache, name);
  file.create({ overwrite: true });
  file.write(bytes);
  try {
    await Sharing.shareAsync(file.uri, {
      mimeType: XLSX_MIME,
      UTI: "org.openxmlformats.spreadsheetml.sheet",
      dialogTitle: "Guardar ventas de la semana",
    });
  } finally {
    if (process.env.EXPO_OS === "ios") {
      try {
        file.delete();
      } catch {}
    }
  }
}

/** Lets the owner choose a backup file; returns its text, or null when canceled. */
export async function readBackupFile(): Promise<string | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ["application/json", "text/plain", "application/octet-stream"],
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (result.canceled || !result.assets?.length) return null;
  const asset = result.assets[0];
  if (asset.size !== undefined && asset.size > BACKUP_MAX_CHARS * 2)
    throw new Error("El archivo es demasiado grande para ser un respaldo.");
  const file = new File(asset.uri);
  try {
    return await file.text();
  } finally {
    // The picker's private copy is not needed once read.
    try {
      file.delete();
    } catch {}
  }
}
