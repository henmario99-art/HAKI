// Perfil → Equipo, Actividad y Mi acceso: the real accounts of HAKI Admin. The
// server decides every permission; here they are only shown and asked for.
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { View } from "react-native";
import { ChevronRight, LockKeyhole, Plus, ShieldCheck } from "@/admin/icons";
import { MotionPressable as Pressable } from "./motion";
import type { Account, AuditEntry, Role } from "./remote-api";
import { useAdmin, usePalette } from "./store";
import { Button, Card, Empty, Field, Screen, space, T, Toggle, useFeedback, useTask } from "./ui";

const ROLES: { role: Role; title: string }[] = [
  { role: "vendedor", title: "Vendedor" },
  { role: "operaciones", title: "Operaciones" },
  { role: "personalizado", title: "Personalizado" },
  { role: "propietario", title: "Propietario" },
];
const roleTitle = (role: Role) => ROLES.find((r) => r.role === role)?.title ?? role;
/** What each role can do (the server has the same list). */
const ROLE_PERMISSIONS: Record<string, string[]> = {
  vendedor: ["ventas.ver", "ventas.editar", "ventas.estado", "ventas.archivar", "fotos.ver"],
  operaciones: ["ventas.ver", "ventas.estado", "cobros.editar", "inventario.editar", "catalogo.editar", "fotos.ver"],
};
const PERMISSIONS: [string, string][] = [
  ["ventas.ver", "Ver ventas"],
  ["ventas.editar", "Crear y editar ventas"],
  ["ventas.estado", "Cambiar el estado de los pedidos"],
  ["ventas.ajustar", "Ajustar precios, envíos y fechas a mano"],
  ["ventas.archivar", "Archivar y restaurar ventas"],
  ["ventas.borrar", "Eliminar ventas para siempre"],
  ["cobros.editar", "Cobros"],
  ["fotos.ver", "Ver fotos de los paquetes"],
  ["inventario.editar", "Inventario"],
  ["catalogo.editar", "Prendas del catálogo"],
  ["tienda.editar", "Ajustes de la tienda"],
  ["descuentos.editar", "Descuentos"],
  ["gastos.ver", "Ver gastos"],
  ["gastos.editar", "Editar gastos"],
  ["ajustes.editar", "Perfil, apariencia y lista negra"],
  ["respaldo.exportar", "Descargar ventas"],
  ["registro.ver", "Ver la actividad"],
];
const when = (iso: string) =>
  new Date(iso).toLocaleString("es-SV", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

function useAccounts() {
  const { access } = useAdmin();
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(() => {
    if (!access) return;
    access.accounts().then(setAccounts, (e: Error) => setError(e.message));
  }, [access]);
  useEffect(load, [load]);
  return { access, accounts, error, reload: load };
}

export function TeamScreen() {
  const { access, accounts, error } = useAccounts();
  const c = usePalette();
  const manage = access?.session?.permissions.includes("cuentas.gestionar");
  return (
    <Screen
      title="Equipo"
      back
      footer={manage ? <Button title="Añadir integrante" icon={Plus} onPress={() => router.push("/equipo/nuevo")} /> : undefined}
    >
      <View style={[space.pad, { gap: 14, paddingTop: 12 }]}>
        {error ? <T color={c.muted}>{error}</T> : null}
        {accounts && !accounts.length ? <Empty title="Aún no hay integrantes" /> : null}
        {(accounts ?? []).map((account) => (
          <Card key={account.id}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Editar integrante ${account.name}`}
              onPress={() => router.push({ pathname: "/equipo/[id]", params: { id: account.id } })}
              style={space.between}
            >
              <View style={{ gap: 6, flex: 1 }}>
                <T size={17} weight="700">{account.name}</T>
                <T size={13} color={c.muted}>
                  {roleTitle(account.role)}
                  {account.status === "activa" ? "" : account.status === "invitada" ? " · Invitación pendiente" : " · Desactivada"}
                </T>
              </View>
              {account.role === "propietario" ? <ShieldCheck color={c.ink} size={20} /> : <ChevronRight size={20} color={c.muted} />}
            </Pressable>
          </Card>
        ))}
        {!access && <Empty title="El equipo se gestiona con los datos reales" />}
      </View>
    </Screen>
  );
}

/** Shown once: the owner gives it to the person, in private. */
function InviteCard({ code }: { code: string }) {
  const c = usePalette();
  return (
    <Card style={{ gap: 10 }}>
      <T size={14} weight="700">Código de invitación</T>
      <T size={20} weight="700" style={{ userSelect: "text", letterSpacing: 1 }}>{code}</T>
      <T size={13} color={c.muted}>
        Dáselo en privado a esa persona. Vence en 24 horas, sirve una vez y no se vuelve a mostrar. Se usa en “Tengo una invitación”.
      </T>
    </Card>
  );
}

export function MemberScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { access, accounts, error } = useAccounts();
  const existing = accounts?.find((a) => a.id === id);
  if (access && id !== "nuevo" && !existing)
    return (
      <Screen title="Integrante" back>
        <View style={[space.pad, { paddingTop: 12 }]}>{accounts || error ? <Empty title={error || "No se encontró la cuenta"} /> : null}</View>
      </Screen>
    );
  return <MemberForm key={existing?.id ?? "nuevo"} existing={existing} />;
}
function MemberForm({ existing }: { existing?: Account }) {
  const { access } = useAdmin();
  const c = usePalette();
  const task = useTask();
  const { show } = useFeedback();
  const [name, setName] = useState(existing?.name ?? "");
  const [email, setEmail] = useState(existing?.email ?? "");
  const [role, setRole] = useState<Role>(existing?.role ?? "vendedor");
  const [permissions, setPermissions] = useState<string[]>(existing?.permissions ?? ROLE_PERMISSIONS.vendedor);
  const [active, setActive] = useState(existing ? existing.status !== "desactivada" : true);
  const [invite, setInvite] = useState("");
  const owner = access?.session?.role === "propietario";
  const own = existing?.id === access?.session?.accountId;
  const choose = (next: Role) => {
    setRole(next);
    if (ROLE_PERMISSIONS[next]) setPermissions(ROLE_PERMISSIONS[next]);
  };
  const toggle = (key: string, on: boolean) => {
    setRole("personalizado");
    setPermissions((list) => (on ? [...list, key] : list.filter((p) => p !== key)));
  };
  const save = () =>
    void task.run(async () => {
      if (!access) throw new Error("El equipo se gestiona con los datos reales.");
      if (existing) {
        await access.updateAccount({ id: existing.id, name, role, permissions, active });
        router.back();
      } else setInvite(await access.createAccount({ email, name, role, permissions }));
    }, existing ? "Integrante guardado" : "Invitación creada");
  const ask = (title: string, message: string, actionTitle: string, work: () => Promise<unknown>, done: string) =>
    show({ title, message, actionTitle, action: () => void task.run(work, done) });
  return (
    <Screen
      title={existing ? "Editar integrante" : "Añadir integrante"}
      back
      footer={invite && !existing ? <Button title="Listo" onPress={() => router.back()} /> : <Button title={existing ? "Guardar integrante" : "Crear invitación"} busy={task.busy} onPress={save} />}
    >
      <View style={[space.pad, { paddingTop: 12, gap: 24 }]}>
        {invite ? <InviteCard code={invite} /> : null}
        <Field label="Nombre del integrante" value={name} onChangeText={setName} placeholder="Ej. Alex Rivera" maxLength={80} />
        <Field label="Correo" value={email} onChangeText={setEmail} editable={!existing} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} maxLength={160} />
        <T size={18} weight="700">Rol</T>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {ROLES.filter((r) => r.role !== "propietario" || owner).map((option) => (
            <Pressable
              key={option.role}
              accessibilityRole="button"
              accessibilityState={{ selected: role === option.role }}
              onPress={() => choose(option.role)}
              style={{ flexGrow: 1, flexBasis: "45%", backgroundColor: role === option.role ? c.action : c.surface, paddingVertical: 13, borderRadius: 11, alignItems: "center" }}
            >
              <T size={12} weight="700" color={role === option.role ? "#fff" : c.ink}>{option.title}</T>
            </Pressable>
          ))}
        </View>
        {role === "propietario" ? null : (
          <>
            <T size={19} weight="700" style={{ marginTop: 8 }}>Permisos por apartado</T>
            <Card style={{ paddingVertical: 0 }}>
              {PERMISSIONS.map(([key, title], index) => (
                <View key={key}>
                  {index ? <View style={{ height: 1, backgroundColor: c.line }} /> : null}
                  <Toggle title={title} value={permissions.includes(key)} onChange={(on) => toggle(key, on)} />
                </View>
              ))}
            </Card>
          </>
        )}
        {existing && !own ? (
          <>
            <Card style={{ paddingVertical: 0 }}>
              <Toggle title="Cuenta activa" value={active} onChange={setActive} />
            </Card>
            <Button
              secondary
              title={`Cerrar sus sesiones${existing.sessions ? ` (${existing.sessions})` : ""}`}
              onPress={() => ask("Cerrar sus sesiones", `${existing.name} tendrá que volver a entrar en todos sus dispositivos.`, "Cerrar sesiones", () => access!.closeSessions(existing.id), "Sesiones cerradas")}
            />
            <Button
              secondary
              title="Invitar de nuevo"
              onPress={() =>
                ask("Invitar de nuevo", "Su contraseña, su verificación y sus sesiones actuales dejarán de servir.", "Invitar", async () => setInvite(await access!.inviteAgain(existing.id)), "Invitación creada")
              }
            />
          </>
        ) : null}
        <Card>
          <View style={space.row}>
            <LockKeyhole color={c.muted} size={22} />
            <View style={{ gap: 4, flex: 1 }}>
              <T size={14} weight="700">Cada persona con su cuenta</T>
              <T size={13} color={c.muted}>Contraseña y verificación propias; cada acción queda en Actividad.</T>
            </View>
          </View>
        </Card>
      </View>
    </Screen>
  );
}

const ACTIONS: Record<string, string> = {
  "sesion.abrir": "Inició sesión",
  "sesion.cerrar": "Cerró sesión",
  "respaldo.exportar": "Descargó ventas",
  "foto.ver": "Abrió la foto de un pedido",
  "imagen.subir": "Subió una imagen",
  "venta.crear": "Creó una venta",
  "venta.editar": "Editó una venta",
  "venta.ajuste": "Ajustó una venta a mano",
  "venta.archivar": "Archivó una venta",
  "venta.restaurar": "Restauró una venta",
  "venta.borrar": "Eliminó una venta para siempre",
};
const actionTitle = (action: string) => ACTIONS[action] ?? action.replaceAll(".", " · ");

/** Who did what, newest first (no buyers' data). */
export function ActivityScreen() {
  const { access } = useAdmin();
  const c = usePalette();
  const [entries, setEntries] = useState<AuditEntry[] | null>(null);
  const [error, setError] = useState("");
  const [more, setMore] = useState(true);
  const task = useTask();
  useEffect(() => {
    access?.audit().then(
      (list) => {
        setEntries(list);
        setMore(list.length === 100);
      },
      (e: Error) => setError(e.message),
    );
  }, [access]);
  const older = () =>
    void task.run(async () => {
      const list = await access!.audit(entries!.at(-1)!.id);
      setEntries([...entries!, ...list]);
      setMore(list.length === 100);
    });
  return (
    <Screen title="Actividad" back>
      <View style={[space.pad, { paddingTop: 12, gap: 14 }]}>
        {error ? <T color={c.muted}>{error}</T> : null}
        {entries && !entries.length ? <Empty title="Aún no hay actividad" /> : null}
        {entries?.length ? (
          <Card style={{ paddingVertical: 0 }}>
            {entries.map((entry, index) => (
              <View key={entry.id} style={{ paddingVertical: 12, gap: 3, borderTopWidth: index ? 1 : 0, borderColor: c.line }}>
                <T size={14} weight="700">{actionTitle(entry.action)}</T>
                <T size={13} color={c.muted}>
                  {entry.accountName || "Sistema"} · {when(entry.at)}
                  {entry.target ? ` · ${entry.target.slice(0, 8)}` : ""}
                </T>
              </View>
            ))}
          </Card>
        ) : null}
        {entries?.length && more ? <Button secondary title="Ver más" busy={task.busy} onPress={older} /> : null}
      </View>
    </Screen>
  );
}

/** One's own access: password and sessions. */
export function AccessScreen() {
  const { access, signOut } = useAdmin();
  const c = usePalette();
  const [password, setPassword] = useState("");
  const task = useTask();
  const session = access?.session;
  return (
    <Screen title="Mi acceso" back>
      <View style={[space.pad, { paddingTop: 12, gap: 20 }]}>
        {session ? (
          <Card style={{ gap: 4 }}>
            <T size={17} weight="700">{session.name}</T>
            <T size={13} color={c.muted}>{session.email} · {roleTitle(session.role)}</T>
          </Card>
        ) : null}
        <Field label="Contraseña nueva" value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" autoCapitalize="none" maxLength={200} />
        <Button
          secondary
          title="Cambiar contraseña"
          busy={task.busy}
          disabled={password.length < 12}
          onPress={() =>
            void task.run(async () => {
              await access!.changePassword(password);
              setPassword("");
            }, "Contraseña cambiada")
          }
        />
        <Button
          secondary
          title="Cerrar sesión en todos los dispositivos"
          onPress={() =>
            void task.run(async () => {
              await access!.closeSessions(session!.accountId);
              await signOut(false);
            })
          }
        />
        <Button title="Cerrar sesión" busy={task.busy} onPress={() => void task.run(() => signOut())} />
      </View>
    </Screen>
  );
}
