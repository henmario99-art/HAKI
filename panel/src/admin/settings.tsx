import { MotionPressable as Pressable } from "./motion";
import { Image } from "expo-image";
import { router, type Href } from "expo-router";
import {
  Archive,
  Repeat,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  CloudDownload,
  FileSpreadsheet,
  FolderOpen,
  History,
  LockKeyhole,
  Moon,
  Pencil,
  RotateCcw,
  Store,
  TicketPercent,
  Sun,
  Trash2,
  Users,
  UserX,
  WandSparkles,
} from "@/admin/icons";
import { pickProfilePhoto } from "./profile-photo";
import { memo, useEffect, useState } from "react";
import { View, type ViewStyle } from "react-native";
import { saveBackupFile, saveSpreadsheetFile, readBackupFile } from "./backup-file";
import { buildWeekXlsx, weekRangeLabel, weekSheetRows } from "./sales-sheet";
import {
  backupCounts,
  decodeBackup,
  DESIGNS,
  localDate,
  shiftDate,
  weekDates,
  type Design,
  type Theme,
} from "./model";
import { useDesktopWeb } from "./desktop/use-desktop";
import { statusAppearance } from "./sales";
import { useAdmin, usePalette } from "./store";
import {
  Button,
  Card,
  Field,
  RowLink,
  Screen,
  space,
  T,
  useFeedback,
  useTask,
} from "./ui";

function Avatar({ size = 62 }: { size?: number }) {
  const { state } = useAdmin();
  const c = usePalette();
  const initials = state.profile.name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((n) => n[0])
    .join("")
    .toUpperCase();
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: c.subtle,
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
      }}
    >
      {state.profile.photo ? (
        <Image
          testID="profile-photo"
          accessibilityLabel={`Foto de ${state.profile.name}`}
          source={{ uri: state.profile.photo }}
          style={{ width: size, height: size }}
          contentFit="cover"
          transition={120}
        />
      ) : (
        <T size={20} weight="700">
          {initials}
        </T>
      )}
    </View>
  );
}
/** Shown in Perfil (app and web) when damaged saved records were set aside
 * as the app opened. Opens Copia de seguridad, where the original is. */
export function RepairsNotice({ style }: { style?: ViewStyle }) {
  const { repairs, remote } = useAdmin();
  // Live data belongs to the server and is never rewritten here: nothing was
  // "kept aside on this device", so the notice only makes sense for local data.
  if (remote || !repairs.length) return null;
  const look = statusAppearance["No retirado"];
  return (
    <Pressable
      testID="repairs-notice"
      accessibilityRole="button"
      onPress={() => router.push("/respaldo")}
      style={[{ padding: 14, borderRadius: 14, gap: 4, backgroundColor: look.bg }, style]}
    >
      <T size={14} weight="700" color={look.color}>
        Había datos dañados
      </T>
      <T size={13} color={look.color}>
        {repairs.join(" ")} El original quedó guardado aparte en este dispositivo; puedes exportarlo en Copia de seguridad.
      </T>
    </Pressable>
  );
}
/** Light or dark in one touch, right in the profile. */
function ThemeChoice({ theme, onChange }: { theme: Theme; onChange: (theme: Theme) => void }) {
  const c = usePalette();
  return (
    <View style={{ paddingVertical: 12 }}>
      <View style={{ flexDirection: "row", padding: 4, borderRadius: 16, borderCurve: "continuous", backgroundColor: c.subtle }}>
        {(["Claro", "Oscuro"] as Theme[]).map((option) => {
          const Icon = option === "Claro" ? Sun : Moon;
          const chosen = option === theme;
          return (
            <Pressable
              key={option}
              accessibilityRole="button"
              accessibilityLabel={`Apariencia ${option}`}
              accessibilityState={{ selected: chosen }}
              onPress={() => {
                if (!chosen) onChange(option);
              }}
              style={{ flex: 1, height: 44, borderRadius: 12, borderCurve: "continuous", flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center", backgroundColor: chosen ? c.ink : "transparent" }}
            >
              <Icon size={18} color={chosen ? c.bg : c.muted} />
              <T size={14} weight="600" color={chosen ? c.bg : c.muted}>{option}</T>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
/** Memoised: opening or leaving the tab does not draw its content again. */
export const ProfileScreen = memo(function ProfileScreen() {
  const { state, remote, mutate, access } = useAdmin();
  const c = usePalette();
  const task = useTask();
  const role = access?.session?.role;
  return (
    <Screen title="Perfil">
      <View style={[space.pad, { gap: 0 }]}>
        <RepairsNotice style={{ marginBottom: 18 }} />
        <Card style={{ padding: 14, borderRadius: 18 }}>
          <View
            style={[space.row, { paddingTop: 2, paddingBottom: 12, gap: 15 }]}
          >
            <Avatar />
            <View style={{ flex: 1, gap: 5 }}>
              <T size={20} weight="700">
                {state.profile.name || "Añade tu nombre"}
              </T>
              <T size={13} color={c.muted}>
                {!role || role === "propietario" ? "Propietario de HAKI" : access?.session?.name}
              </T>
            </View>
          </View>
          <View style={{ borderTopWidth: 1, borderColor: c.line }}>
            <RowLink
              title="Editar perfil"
              icon={Pencil}
              onPress={() => router.push("/perfil/editar")}
            />
          </View>
        </Card>
        <T size={18} weight="700" style={{ marginTop: 32, marginBottom: 14 }}>
          Configuración
        </T>
        <Card style={{ paddingVertical: 0, borderRadius: 18 }}>
          <ThemeChoice
            theme={state.theme}
            onChange={(theme) => void task.run(() => mutate({ type: "theme", theme }))}
          />
          <View style={{ height: 1, backgroundColor: c.line }} />
          <RowLink
            title="Apariencia"
            right={state.design ?? "Clásico"}
            icon={WandSparkles}
            onPress={() => router.push("/perfil/apariencia")}
          />
          <View
            style={{ height: 1, backgroundColor: c.line, marginLeft: 50 }}
          />
          <RowLink
            title="Equipo"
            icon={Users}
            onPress={() => router.push("/equipo")}
          />
          <View
            style={{ height: 1, backgroundColor: c.line, marginLeft: 50 }}
          />
          <RowLink
            title="Copia de seguridad"
            icon={CloudDownload}
            onPress={() => router.push("/respaldo")}
          />
          {remote && (
            <>
              <View style={{ height: 1, backgroundColor: c.line, marginLeft: 50 }} />
              <RowLink title="Actividad" icon={History} onPress={() => router.push("/actividad" as Href)} />
              <View style={{ height: 1, backgroundColor: c.line, marginLeft: 50 }} />
              <RowLink title="Mi acceso" icon={LockKeyhole} onPress={() => router.push("/perfil/acceso" as Href)} />
              <View style={{ height: 1, backgroundColor: c.line, marginLeft: 50 }} />
              <RowLink title="Tienda" icon={Store} onPress={() => router.push("/tienda" as Href)} />
              <View style={{ height: 1, backgroundColor: c.line, marginLeft: 50 }} />
              <RowLink
                title="Descuentos"
                icon={TicketPercent}
                right={state.storeDiscount ? `${state.storeDiscount} %` : undefined}
                onPress={() => router.push("/descuentos" as Href)}
              />
            </>
          )}
        </Card>
        <T size={18} weight="700" style={{ marginTop: 32, marginBottom: 14 }}>
          Ventas
        </T>
        <Card style={{ paddingVertical: 0, borderRadius: 18 }}>
          <RowLink
            title="Ventas archivadas"
            right={String(state.orders.filter((o) => o.archived).length)}
            icon={Archive}
            onPress={() => router.push("/archivadas")}
          />
          <View
            style={{ height: 1, backgroundColor: c.line, marginLeft: 50 }}
          />
          <RowLink
            title="Cambios"
            right={String(state.orders.filter((o) => o.exchangeOf && !o.archived).length)}
            icon={Repeat}
            onPress={() => router.push("/cambios" as Href)}
          />
          <View
            style={{ height: 1, backgroundColor: c.line, marginLeft: 50 }}
          />
          <RowLink
            title="Lista negra"
            right={String((state.blacklist ?? []).length)}
            icon={UserX}
            onPress={() => router.push("/lista-negra")}
          />
        </Card>
        <T size={22} weight="700" style={{ marginTop: 25, marginBottom: 14 }}>
          Negocio
        </T>
        <Card>
          <View style={space.row}>
            <View
              style={{
                width: 50,
                height: 50,
                backgroundColor: c.bg,
                borderRadius: 13,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Store size={25} color={c.ink} />
            </View>
            <View style={{ gap: 5 }}>
              <T size={17} weight="700">
                HAKI
              </T>
              <T size={13} color={c.muted}>
                Espacio de trabajo
              </T>
            </View>
          </View>
        </Card>
        <T
          size={11}
          color={c.muted}
          style={{ marginTop: 18, textAlign: "center" }}
        >
          {remote
            ? "Tus datos se guardan en tu cuenta de HAKI"
            : "Los datos se guardan solo en este dispositivo"}
        </T>
      </View>
    </Screen>
  );
});
export function EditProfileScreen() {
  const { state, mutate } = useAdmin();
  const c = usePalette();
  const [name, setName] = useState(state.profile.name);
  const [email, setEmail] = useState(state.profile.email);
  const task = useTask();
  const photoTask = useTask();
  const changePhoto = () =>
    void photoTask.run(async () => {
      const photo = await pickProfilePhoto();
      if (photo) await mutate({ type: "profile-photo", photo });
    });
  const removePhoto = () =>
    void photoTask.run(
      () => mutate({ type: "profile-photo", photo: null }),
      "Foto eliminada",
    );
  return (
    <Screen
      title="Editar perfil"
      back
      footer={
        <Button
          title="Guardar cambios"
          busy={task.busy}
          onPress={() =>
            void task.run(async () => {
              await mutate({ type: "profile", name, email });
              router.back();
            }, "Perfil guardado")
          }
        />
      }
    >
      <View style={[space.pad, { gap: 22, paddingTop: 14 }]}>
        <View style={space.row}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={state.profile.photo ? "Cambiar foto de perfil" : "Añadir foto de perfil"}
            disabled={photoTask.busy}
            onPress={changePhoto}
          >
            <Avatar size={72} />
            <View
              pointerEvents="none"
              style={{
                position: "absolute",
                right: -2,
                bottom: -2,
                width: 26,
                height: 26,
                borderRadius: 13,
                backgroundColor: c.ink,
                borderWidth: 2,
                borderColor: c.bg,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Camera size={13} color={c.bg} />
            </View>
          </Pressable>
          <View style={{ flex: 1, gap: 6 }}>
            <T size={20} weight="700">
              {state.profile.name || "Añade tu nombre"}
            </T>
            <T size={13} color={c.muted}>
              Cuenta de HAKI
            </T>
          </View>
        </View>
        <View style={[space.row, { gap: 10 }]}>
          <Button
            secondary
            title={state.profile.photo ? "Cambiar foto" : "Añadir foto"}
            icon={Camera}
            busy={photoTask.busy}
            onPress={changePhoto}
            style={{ flex: 1 }}
          />
          {state.profile.photo && (
            <Button
              secondary
              title="Quitar foto"
              icon={Trash2}
              disabled={photoTask.busy}
              onPress={removePhoto}
              style={{ flex: 1 }}
            />
          )}
        </View>
        <T size={21} weight="700" style={{ marginTop: 12 }}>
          Datos personales
        </T>
        <Field
          label="Nombre completo"
          value={name}
          onChangeText={setName}
          autoCapitalize="words"
        />
        <Field
          label="Correo electrónico"
          placeholder="Añadir correo"
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
        />
      </View>
    </Screen>
  );
}
function ThemePreview({ dark }: { dark: boolean }) {
  return (
    <View
      style={{
        height: 116,
        borderRadius: 10,
        backgroundColor: dark ? "#2B3130" : "#ECEFEC",
        paddingVertical: 12,
        paddingHorizontal: 24,
      }}
    >
      <View
        style={{
          flex: 1,
          borderRadius: 8,
          backgroundColor: dark ? "#000000" : "#fff",
          padding: 10,
          gap: 7,
        }}
      >
        <View
          style={{
            width: 36,
            height: 5,
            backgroundColor: dark ? "#E6ECE7" : "#282E2B",
            borderRadius: 3,
          }}
        />
        {[0, 1].map((n) => (
          <View
            key={n}
            style={{
              height: 18,
              backgroundColor: dark ? "#3C4541" : "#E2E7E3",
              padding: 5,
              borderRadius: 3,
            }}
          >
            <View
              style={{
                height: 3,
                width: n ? 30 : 40,
                backgroundColor: dark ? "#DFE5E0" : "#303632",
                borderRadius: 2,
              }}
            />
          </View>
        ))}
      </View>
    </View>
  );
}
export function AppearanceScreen() {
  const { state, mutate } = useAdmin();
  const c = usePalette();
  const task = useTask();
  const desktop = useDesktopWeb();
  return (
    <Screen title="Apariencia" back>
      <View style={[space.pad, { paddingTop: 12 }]}>
        <T size={20} weight="700" style={{ marginBottom: 20 }}>
          Tema de la app
        </T>
        <View style={{ flexDirection: "row", gap: 16 }}>
          {(["Claro", "Oscuro"] as Theme[]).map((theme) => (
            <Pressable
              key={theme}
              accessibilityRole="button"
              accessibilityLabel={`Tema ${theme}`}
              accessibilityState={{ selected: state.theme === theme }}
              onPress={() =>
                void task.run(() => mutate({ type: "theme", theme }))
              }
              style={{
                flex: 1,
                borderRadius: 16,
                borderWidth: 1,
                borderColor: state.theme === theme ? c.blue : c.line,
                padding: 10,
              }}
            >
              <ThemePreview dark={theme === "Oscuro"} />
              <View
                style={[
                  space.between,
                  { paddingVertical: 17, paddingHorizontal: 6 },
                ]}
              >
                <View style={[space.row, { gap: 6 }]}>
                  {theme === "Claro" ? (
                    <Sun color={c.ink} size={19} />
                  ) : (
                    <Moon color={c.ink} size={19} />
                  )}
                  <T weight="700">{theme}</T>
                </View>
                {state.theme === theme && (
                  <View
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: 11,
                      backgroundColor: c.action,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Check size={14} color="#fff" />
                  </View>
                )}
              </View>
            </Pressable>
          ))}
        </View>
        {/* The app's look; the desktop web layout has its own and ignores it. */}
        {!desktop && (
          <>
            <T size={20} weight="700" style={{ marginTop: 30, marginBottom: 6 }}>
              Diseño de la app
            </T>
            <T size={13} color={c.muted} style={{ marginBottom: 18 }}>
              Las mismas funciones y animaciones; cambia el encabezado.
            </T>
            <View style={{ flexDirection: "row", gap: 16 }}>
              {DESIGNS.map((design) => {
                const chosen = (state.design ?? "Clásico") === design;
                return (
                  <Pressable
                    key={design}
                    accessibilityRole="button"
                    accessibilityLabel={`Diseño ${design}`}
                    accessibilityState={{ selected: chosen }}
                    onPress={() => void task.run(() => mutate({ type: "design", design }))}
                    style={{ flex: 1, borderRadius: 16, borderWidth: 1, borderColor: chosen ? c.blue : c.line, padding: 10 }}
                  >
                    <DesignPreview design={design} dark={state.theme === "Oscuro"} />
                    <View style={[space.between, { paddingVertical: 17, paddingHorizontal: 6 }]}>
                      <View style={{ gap: 2 }}>
                        <T weight="700">{design}</T>
                        <T size={11} color={c.muted}>{design === "Clásico" ? "Encabezado negro" : "Encabezado suave"}</T>
                      </View>
                      {chosen && (
                        <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: c.action, alignItems: "center", justifyContent: "center" }}>
                          <Check size={14} color="#fff" />
                        </View>
                      )}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </>
        )}
      </View>
    </Screen>
  );
}

/** Miniature of each design: header block, calendar row with the capsule,
 * and two list rows, in the current light or dark theme. */
function DesignPreview({ design, dark }: { design: Design; dark: boolean }) {
  const air = design === "Aire";
  const page = dark ? (air ? "#0B0C0B" : "#000000") : "#FFFFFF";
  const header = air ? (dark ? "#1B1E1C" : "#EEF1EE") : dark ? "#FFFFFF" : "#000000";
  const ink = air ? (dark ? "#F3F5F3" : "#171817") : dark ? "#000000" : "#FFFFFF";
  const capsule = air ? (dark ? "rgba(255,255,255,.14)" : "rgba(0,0,0,.1)") : dark ? "rgba(0,0,0,.29)" : "rgba(255,255,255,.29)";
  const row = dark ? "#2A2E2C" : "#ECEFEC";
  return (
    <View style={{ height: 132, borderRadius: 10, overflow: "hidden", backgroundColor: page, borderWidth: 1, borderColor: dark ? "#262A28" : "#E4E7E2" }}>
      <View style={{ backgroundColor: header, paddingHorizontal: 10, paddingTop: 10, paddingBottom: 8, borderBottomLeftRadius: 14, borderBottomRightRadius: 14, gap: 8 }}>
        <View style={{ width: 40, height: 6, borderRadius: 3, backgroundColor: ink }} />
        <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
          {[0, 1, 2, 3, 4].map((i) => (
            <View key={i} style={{ width: 14, height: 22, borderRadius: 7, alignItems: "center", justifyContent: "center", backgroundColor: i === 2 ? capsule : "transparent" }}>
              <View style={{ width: 6, height: 4, borderRadius: 2, backgroundColor: ink, opacity: 0.85 }} />
            </View>
          ))}
        </View>
      </View>
      <View style={{ padding: 10, gap: 6 }}>
        {[38, 28].map((w) => (
          <View key={w} style={{ height: 14, borderRadius: 4, backgroundColor: row, justifyContent: "center", paddingHorizontal: 5 }}>
            <View style={{ width: w, height: 3, borderRadius: 2, backgroundColor: dark ? "#DFE5E0" : "#303632" }} />
          </View>
        ))}
      </View>
    </View>
  );
}

const longDate = (iso: string) =>
  new Date(iso).toLocaleDateString("es-SV", { day: "numeric", month: "long", year: "numeric" });
const countsText = (counts: ReturnType<typeof backupCounts>) =>
  `${counts.orders} ventas · ${counts.products} prendas · ${counts.expenses} gastos · ${counts.blacklist} en lista negra`;

/** Sales of one week as a spreadsheet (.xlsx: it opens in Google Sheets, Excel
 * and Numbers), laid out like the owner's own sheet. The owner picks the week. */
function WeekSheetCard() {
  const { state, access } = useAdmin();
  const c = usePalette();
  const task = useTask();
  const [date, setDate] = useState(() => localDate());
  const days = weekDates(date);
  const range = weekRangeLabel(days);
  const count = weekSheetRows(state, date).length;
  const step = (weeks: number) => setDate((d) => shiftDate(d, weeks * 7));
  const download = () =>
    void task.run(async () => {
      // Permission, a recent verification code and the log, on the server.
      await access?.authorizeExport("ventas-semana");
      const sheet = buildWeekXlsx(state, date);
      await saveSpreadsheetFile(sheet.bytes, sheet.name);
    }, "Hoja de cálculo lista");
  const arrow = (weeks: number, label: string, Icon: typeof ChevronLeft) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => step(weeks)}
      style={{ width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: c.bg }}
    >
      <Icon size={20} color={c.ink} />
    </Pressable>
  );
  return (
    <Card style={{ gap: 14 }}>
      <View style={space.row}>
        <View style={{ width: 50, height: 50, borderRadius: 13, alignItems: "center", justifyContent: "center", backgroundColor: c.bg }}>
          <FileSpreadsheet color={c.ink} size={26} />
        </View>
        <View style={{ flex: 1, gap: 5 }}>
          <T weight="700" size={17}>
            Ventas por semana
          </T>
          <T size={13} color={c.muted}>
            Hoja de cálculo para Google Sheets
          </T>
        </View>
      </View>
      <View style={[space.between, { gap: 8 }]}>
        {arrow(-1, "Semana anterior", ChevronLeft)}
        <View style={{ flex: 1, alignItems: "center", gap: 2 }}>
          <T size={15} weight="700" style={{ textAlign: "center" }}>
            {range}
          </T>
          <T size={12} color={c.muted}>
            {count === 1 ? "1 venta" : `${count} ventas`}
          </T>
        </View>
        {arrow(1, "Semana siguiente", ChevronRight)}
      </View>
      <Button title="Descargar hoja de cálculo" icon={FileSpreadsheet} busy={task.busy} disabled={count === 0} onPress={download} />
    </Card>
  );
}

/** Perfil → Copia de seguridad: the weekly sales spreadsheet and, only on
 * this device's own test data, a real .json file with every datum (orders,
 * package photos, inventory, expenses, blacklist, profile). Restoring
 * replaces everything on this device, always after a confirmation. */
export function BackupScreen() {
  const { state, remote, exportBackup: backupFile, restoreBackup: restore, startOrder, recoveryCopy } = useAdmin();
  const c = usePalette();
  const exportTask = useTask();
  const importTask = useTask();
  const recoveryTask = useTask();
  const { show } = useFeedback();
  // The original text kept when damaged records were set aside (rare).
  const [hasRecovery, setHasRecovery] = useState(false);
  useEffect(() => {
    let live = true;
    recoveryCopy().then(
      (raw) => live && setHasRecovery(raw !== null),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [recoveryCopy]);
  const exportRecovery = () =>
    void recoveryTask.run(async () => {
      const raw = await recoveryCopy();
      if (raw === null) throw new Error("No hay una copia original guardada.");
      await saveBackupFile(raw, `haki-datos-originales-${localDate()}.json`);
    }, "Copia exportada");
  const exportBackup = () =>
    void exportTask.run(async () => {
      await saveBackupFile(await backupFile(), `haki-respaldo-${localDate()}.json`);
    }, "Respaldo exportado");
  const restoreBackup = () =>
    void importTask.run(async () => {
      const text = await readBackupFile();
      if (text === null) return;
      const backup = decodeBackup(text);
      show({
        title: "Restaurar respaldo",
        message: `Se reemplazarán todos los datos de este dispositivo por el respaldo del ${longDate(backup.exportedAt)}: ${countsText(backupCounts(backup.state))}. No se puede deshacer.`,
        actionTitle: "Restaurar",
        action: () =>
          void importTask.run(async () => {
            await restore(backup.state);
            startOrder();
          }, "Respaldo restaurado"),
      });
    });
  return (
    <Screen title="Copia de seguridad" back>
      <View style={[space.pad, { paddingTop: 12, gap: 20 }]}>
        <WeekSheetCard />
        {!remote && (
        <>
        <Card style={{ gap: 14 }}>
          <View style={space.row}>
            <View style={{ width: 50, height: 50, borderRadius: 13, alignItems: "center", justifyContent: "center", backgroundColor: c.bg }}>
              <CloudDownload color={c.ink} size={26} />
            </View>
            <View style={{ flex: 1, gap: 5 }}>
              <T weight="700" size={17}>
                Exportar respaldo
              </T>
              <T size={13} color={c.muted}>
                {countsText(backupCounts(state))}
              </T>
            </View>
          </View>
          <T size={13} color={c.muted}>
            El archivo incluye nombres, teléfonos, destinos y fotos de clientes. Guárdalo en un lugar privado.
          </T>
          <Button title="Exportar archivo" icon={CloudDownload} busy={exportTask.busy} onPress={exportBackup} />
        </Card>
        <Card style={{ gap: 14 }}>
          <View style={space.row}>
            <View style={{ width: 50, height: 50, borderRadius: 13, alignItems: "center", justifyContent: "center", backgroundColor: c.bg }}>
              <RotateCcw color={c.ink} size={24} />
            </View>
            <View style={{ flex: 1, gap: 5 }}>
              <T weight="700" size={17}>
                Restaurar desde archivo
              </T>
              <T size={13} color={c.muted}>
                Reemplaza los datos de este dispositivo
              </T>
            </View>
          </View>
          <Button secondary title="Elegir archivo" icon={FolderOpen} busy={importTask.busy} onPress={restoreBackup} />
        </Card>
        {hasRecovery && (
          <Card style={{ gap: 14 }}>
            <View style={{ gap: 5 }}>
              <T weight="700" size={17}>
                Datos dañados apartados
              </T>
              <T size={13} color={c.muted}>
                Copia del texto original, tal como estaba antes de apartar lo dañado. Contiene datos de clientes.
              </T>
            </View>
            <Button secondary title="Exportar copia original" busy={recoveryTask.busy} onPress={exportRecovery} />
          </Card>
        )}
        </>
        )}
      </View>
    </Screen>
  );
}
