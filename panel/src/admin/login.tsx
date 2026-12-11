import { useRef, useState, type ReactNode, type RefObject } from "react";
import { ActivityIndicator, Linking, Platform, Pressable, ScrollView, Text, TextInput, useColorScheme, View, type TextInputProps } from "react-native";
import { Eye, EyeOff } from "./icons";
import type { Enrollment, HttpApi } from "./remote-api";

/** Plain colours: it shows before the data (and its palette) are loaded. It follows
 * the phone's light or dark mode. */
const light = { bg: "#FFFFFF", field: "#F2F2F7", line: "#E4E4E4", focus: "#0A0A0A", ink: "#0A0A0A", muted: "#6F6F6F", hint: "#A7A7A7", error: "#C2412D", button: "#0A0A0A", buttonInk: "#FFFFFF" };
const dark = { bg: "#0A0A0A", field: "#171717", line: "#2C2C2C", focus: "#FFFFFF", ink: "#FFFFFF", muted: "#A0A0A0", hint: "#6D6D72", error: "#F3A59C", button: "#FFFFFF", buttonInk: "#0A0A0A" };
type Colors = typeof light;
const font = { fontFamily: "DM Sans" } as const;

function useColors(): Colors {
  return useColorScheme() === "dark" ? dark : light;
}

function Frame({ title, notice, error, children }: { title: string; notice?: string; error: string; children: ReactNode }) {
  const c = useColors();
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: c.bg }}
      contentContainerStyle={{ flexGrow: 1, justifyContent: "center", paddingHorizontal: 28, paddingVertical: 48 }}
      keyboardShouldPersistTaps="handled"
    >
      <View style={{ gap: 22, width: "100%", maxWidth: 400, alignSelf: "center" }}>
        <View style={{ alignItems: "center", gap: 8, marginBottom: 10 }}>
          <Text accessibilityRole="header" style={[font, { fontSize: 30, fontWeight: "700", letterSpacing: -0.7, color: c.ink, textAlign: "center" }]}>
            {title}
          </Text>
          {notice ? <Text style={[font, { fontSize: 15, lineHeight: 21, color: c.muted, textAlign: "center" }]}>{notice}</Text> : null}
        </View>
        {children}
        {error ? (
          <Text accessibilityRole="alert" style={[font, { fontSize: 14, lineHeight: 20, color: c.error, textAlign: "center" }]}>
            {error}
          </Text>
        ) : null}
      </View>
    </ScrollView>
  );
}
/** A labelled field. With `revealable`, an eye button shows or hides the password. */
function Input(props: TextInputProps & { label: string; revealable?: boolean }) {
  const { label, revealable, secureTextEntry, onFocus, onBlur, ...rest } = props;
  const c = useColors();
  const [focused, setFocused] = useState(false);
  const [shown, setShown] = useState(false);
  const EyeIcon = shown ? EyeOff : Eye;
  return (
    <View style={{ gap: 8 }}>
      <Text style={[font, { fontSize: 13, fontWeight: "600", color: c.muted, marginLeft: 4 }]}>{label}</Text>
      <View style={{ justifyContent: "center" }}>
        <TextInput
          accessibilityLabel={label}
          placeholderTextColor={c.hint}
          autoCapitalize="none"
          autoCorrect={false}
          {...rest}
          secureTextEntry={secureTextEntry && !shown}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[
            font,
            {
              height: 54,
              borderRadius: 14,
              borderCurve: "continuous",
              paddingLeft: 16,
              paddingRight: revealable ? 54 : 16,
              backgroundColor: c.field,
              borderWidth: 1,
              borderColor: focused ? c.focus : c.line,
              color: c.ink,
              fontSize: 17,
            },
            web ? ({ outlineStyle: "none" } as object) : null,
          ]}
        />
        {revealable ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={shown ? "Ocultar contraseña" : "Mostrar contraseña"}
            onPress={() => setShown((s) => !s)}
            hitSlop={6}
            style={({ pressed }) => ({ position: "absolute", right: 6, width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.6 : 1 })}
          >
            <EyeIcon size={21} color={c.muted} strokeWidth={2} />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}
function Primary({ title, busy, disabled, onPress }: { title: string; busy: boolean; disabled: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      disabled={disabled || busy}
      style={({ pressed }) => ({
        height: 54,
        marginTop: 6,
        borderRadius: 27,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: c.button,
        opacity: disabled ? 0.35 : pressed ? 0.8 : 1,
        transform: [{ scale: pressed && !disabled ? 0.98 : 1 }],
      })}
    >
      {busy ? <ActivityIndicator color={c.buttonInk} /> : <Text style={[font, { color: c.buttonInk, fontWeight: "700", fontSize: 17 }]}>{title}</Text>}
    </Pressable>
  );
}
function Quiet({ title, onPress }: { title: string; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={onPress} style={{ minHeight: 44, alignItems: "center", justifyContent: "center" }}>
      <Text style={[font, { color: c.muted, fontSize: 15, fontWeight: "600" }]}>{title}</Text>
    </Pressable>
  );
}
function Note({ children }: { children: string }) {
  const c = useColors();
  return <Text style={[font, { color: c.muted, fontSize: 15, lineHeight: 21 }]}>{children}</Text>;
}
function Secret({ children }: { children: string }) {
  const c = useColors();
  return (
    <View style={{ borderRadius: 14, borderCurve: "continuous", padding: 16, backgroundColor: c.field, borderWidth: 1, borderColor: c.line }}>
      <Text selectable style={{ color: c.ink, fontSize: 16, lineHeight: 26, letterSpacing: 1, fontVariant: ["tabular-nums"] }}>
        {children}
      </Text>
    </View>
  );
}

const web = Platform.OS === "web";

/** On the web, email and password go in a real <form>: Safari (iCloud Keychain)
 * and Chrome then offer to save the password and fill it next time, with Face ID
 * on the iPhone. The panel itself never stores it. The hidden submit button lets
 * Enter send the form; the visible button sends it with requestSubmit(). */
function LoginForm({ formRef, onSubmit, children }: { formRef: RefObject<HTMLFormElement | null>; onSubmit: () => void; children: ReactNode }) {
  if (!web) return <>{children}</>;
  return (
    <form
      ref={formRef}
      method="post"
      action="#"
      autoComplete="on"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
      style={{ display: "flex", flexDirection: "column", gap: 18, margin: 0 }}
    >
      {children}
      <button
        type="submit"
        tabIndex={-1}
        aria-hidden
        style={{ position: "absolute", width: 1, height: 1, padding: 0, border: 0, opacity: 0, overflow: "hidden", pointerEvents: "none" }}
      />
    </form>
  );
}

type Step = "login" | "code" | "invite" | "setup" | "recovery";

/** Sign in with one's own account: email and password. (A server that still asks
 * for the code of the verification app leads to that step.) A new account starts
 * with the invitation its owner gave. */
export function LoginScreen({ api, onDone, notice }: { api: HttpApi; onDone: () => void; notice?: string }) {
  const [step, setStep] = useState<Step>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [invite, setInvite] = useState("");
  const [challenge, setChallenge] = useState("");
  const [setup, setSetup] = useState<Enrollment | null>(null);
  const [recovery, setRecovery] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const formRef = useRef<HTMLFormElement | null>(null);
  const go = (next: Step) => {
    setStep(next);
    setCode("");
    setError("");
  };
  const run = async (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (e) {
      setError((e as Error).message);
      // The challenge ended: the password is asked again.
      if (step === "code" && /empieza de nuevo/i.test((e as Error).message)) setStep("login");
    } finally {
      setBusy(false);
    }
  };
  const signIn = () =>
    void run(async () => {
      const next = await api.login(email.trim(), password);
      if (next === null) return onDone();
      setChallenge(next);
      setPassword("");
      go("code");
    });
  const canSignIn = !!email.trim() && !!password;
  // The form's submit event is what makes the browser offer to save the password.
  const submitLogin = () => {
    const form = formRef.current;
    if (form && typeof form.requestSubmit === "function") form.requestSubmit();
    else if (canSignIn) signIn();
  };
  const verify = () =>
    void run(async () => {
      await api.verify(challenge, code.trim());
      onDone();
    });
  const openInvite = () =>
    void run(async () => {
      setSetup(await api.startEnrollment(invite.trim()));
      setPassword("");
      go("setup");
    });
  const enroll = () =>
    void run(async () => {
      setRecovery(await api.finishEnrollment(invite.trim(), setup!.challenge, password, code.trim()));
      setPassword("");
      go("recovery");
    });

  if (step === "code")
    return (
      <Frame title="Bienvenido de nuevo" notice="Escribe el código de 6 números de tu app de verificación." error={error}>
        <Input label="Código" value={code} onChangeText={setCode} onSubmitEditing={verify} autoFocus autoComplete="one-time-code" maxLength={24} />
        <Primary title="Entrar" busy={busy} disabled={code.trim().length < 6} onPress={verify} />
        <Quiet title="Volver" onPress={() => go("login")} />
      </Frame>
    );
  if (step === "invite")
    return (
      <Frame title="Nueva cuenta" notice="Escribe el código de invitación que te dio el propietario." error={error}>
        <Input label="Código de invitación" value={invite} onChangeText={setInvite} onSubmitEditing={openInvite} autoCapitalize="characters" autoFocus maxLength={40} />
        <Primary title="Continuar" busy={busy} disabled={invite.trim().length < 10} onPress={openInvite} />
        <Quiet title="Volver" onPress={() => go("login")} />
      </Frame>
    );
  if (step === "setup" && setup)
    return (
      <Frame title={`Hola, ${setup.name}`} notice={`1. En tu app de verificación (Google Authenticator, Contraseñas de Apple…) añade esta clave para ${setup.email}:`} error={error}>
        <Secret>{setup.secret.match(/.{1,4}/g)!.join(" ")}</Secret>
        <Quiet title="Abrir en mi app de verificación" onPress={() => void Linking.openURL(setup.otpauth).catch(() => setError("No se pudo abrir. Copia la clave a mano."))} />
        <Note>2. Crea tu contraseña (12 caracteres o más) y escribe el código que muestra la app. Ese código se pide de nuevo antes de las acciones delicadas.</Note>
        <Input label="Contraseña nueva" value={password} onChangeText={setPassword} secureTextEntry revealable autoComplete="new-password" maxLength={200} />
        <Input label="Código de 6 números" value={code} onChangeText={setCode} onSubmitEditing={enroll} keyboardType="number-pad" maxLength={7} />
        <Primary title="Crear mi cuenta" busy={busy} disabled={password.length < 12 || code.trim().length < 6} onPress={enroll} />
        <Quiet title="Volver" onPress={() => go("login")} />
      </Frame>
    );
  if (step === "recovery")
    return (
      <Frame title="Códigos de recuperación" notice="Guárdalos en un lugar privado: no se vuelven a mostrar." error={error}>
        <Secret>{recovery.join("\n")}</Secret>
        <Primary title="Ya los guardé" busy={false} disabled={false} onPress={onDone} />
      </Frame>
    );
  return (
    <Frame title="Bienvenido de nuevo" notice={notice} error={error}>
      <LoginForm formRef={formRef} onSubmit={() => canSignIn && signIn()}>
        <Input
          label="Correo"
          nativeID="haki-email"
          placeholder="tucorreo@ejemplo.com"
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoComplete="username"
          inputMode="email"
          maxLength={160}
          autoFocus
        />
        {/* On the web Enter sends the form, so onSubmitEditing would sign in twice. */}
        <Input
          label="Contraseña"
          nativeID="haki-password"
          placeholder="Tu contraseña"
          value={password}
          onChangeText={setPassword}
          onSubmitEditing={web ? undefined : signIn}
          secureTextEntry
          revealable
          autoComplete="current-password"
          maxLength={200}
        />
        <Primary title="Entrar" busy={busy} disabled={!canSignIn} onPress={submitLogin} />
      </LoginForm>
      <Quiet title="Tengo una invitación" onPress={() => go("invite")} />
    </Frame>
  );
}

/** Asked right before a delicate action (export, delete for good, accounts). */
export function CodePrompt({ onConfirm, onCancel }: { onConfirm: (code: string) => Promise<void>; onCancel: () => void }) {
  const c = useColors();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const confirm = () => {
    if (busy || code.trim().length < 6) return;
    setBusy(true);
    setError("");
    onConfirm(code.trim()).catch((e: Error) => {
      setError(e.message);
      setCode("");
      setBusy(false);
    });
  };
  return (
    <View
      accessibilityViewIsModal
      role="dialog"
      aria-modal
      style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, zIndex: 1000, justifyContent: "center", padding: 24, backgroundColor: "rgba(0,0,0,0.5)" }}
    >
      <View style={{ gap: 16, width: "100%", maxWidth: 400, alignSelf: "center", borderRadius: 24, borderCurve: "continuous", padding: 24, backgroundColor: c.bg }}>
        <Text style={[font, { fontSize: 21, fontWeight: "700", letterSpacing: -0.3, color: c.ink }]}>Confirma que eres tú</Text>
        <Note>Escribe el código de 6 números de tu app de verificación.</Note>
        <Input label="Código de verificación" value={code} onChangeText={setCode} onSubmitEditing={confirm} autoFocus keyboardType="number-pad" autoComplete="one-time-code" maxLength={7} />
        {error ? <Text accessibilityRole="alert" style={[font, { fontSize: 14, color: c.error }]}>{error}</Text> : null}
        <Primary title="Confirmar" busy={busy} disabled={code.trim().length < 6} onPress={confirm} />
        <Quiet title="Cancelar" onPress={onCancel} />
      </View>
    </View>
  );
}
