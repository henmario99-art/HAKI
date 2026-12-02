import { BACKUP_MAX_CHARS } from "./model";

/** Browser: downloads the backup as a .json file. */
export async function saveBackupFile(json: string, name: string) {
  const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
  try {
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    link.rel = "noopener";
    document.body.appendChild(link);
    link.click();
    link.remove();
  } finally {
    // Give the browser a moment to start the download before freeing it.
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }
}

/** Browser: downloads the weekly sales spreadsheet (.xlsx). */
export async function saveSpreadsheetFile(bytes: Uint8Array, name: string) {
  const blob = new Blob([bytes as BlobPart], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  try {
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    link.rel = "noopener";
    document.body.appendChild(link);
    link.click();
    link.remove();
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }
}

/** Browser: lets the owner choose a backup file; returns its text, or null
 * when the dialog is closed without a file. */
export function readBackupFile(): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json,application/json";
    input.style.display = "none";
    let settled = false;
    // Browsers without the "cancel" event: when the window gets the focus back
    // and no file was chosen, the dialog was closed.
    const onFocus = () =>
      setTimeout(() => {
        if (!input.files?.length) finish(null);
      }, 1000);
    const finish = (value: string | null, error?: Error) => {
      if (settled) return;
      settled = true;
      window.removeEventListener("focus", onFocus);
      input.remove();
      if (error) reject(error);
      else resolve(value);
    };
    input.addEventListener("change", () => {
      const file = input.files?.[0];
      if (!file) return finish(null);
      if (file.size > BACKUP_MAX_CHARS * 2)
        return finish(null, new Error("El archivo es demasiado grande para ser un respaldo."));
      file.text().then(
        (text) => finish(text),
        () => finish(null, new Error("No se pudo leer el archivo.")),
      );
    });
    input.addEventListener("cancel", () => finish(null));
    window.addEventListener("focus", onFocus);
    document.body.appendChild(input);
    input.click();
  });
}
