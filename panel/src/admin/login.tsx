import { useRef, useState, type ReactNode, type RefObject } from "react";
import { ActivityIndicator, Linking, Platform, Pressable, ScrollView, Text, TextInput, View, type TextInputProps } from "react-native";
import type { Enrollment, HttpApi } from "./remote-api";

const dark = { bg: "#0B0D0C", field: "#1C1F1D", ink: "#F1F3F0", muted: "#ABB4AE", hint: "#5B625D", error: "#F3A59C" };

/** Plain styles: it shows before the data (and its palette) are loaded. */
function Frame({ title = "HAKI Admin", notice, error, children }: { title?: string; notice: string; error: string; children: ReactNode }) {
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: dark.bg }}
      contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: 30 }}
      keyboardShouldPersistTaps="handled"
    >
      <View style={{ gap: 18, width: "100%", maxWidth: 460, alignSelf: "center" }}>
        <Text style={{ fontSize: 32, fontWeight: "700", color: dark.ink }}>{title}</Text>
        <Text style={{ color: dark.muted }}>{notice}</Text>
        {children}
        {error ? <Text accessibilityRole="alert" style={{ color: dark.error }}>{error}</Text> : null}
      </View>
    </ScrollView>
  );
}
function Input(props: TextInputProps & { label: string }) {
  const { label, ...rest } = props;
  return (
    <TextInput
      accessibilityLabel={label}
      placeholder={label}
      placeholderTextColor={dark.hint}
      autoCapitalize="none"
      autoCorrect={false}
      {...rest}
      style={{ height: 52, borderRadius: 12, paddingHorizontal: 16, backgroundColor: dark.field, color: dark.ink, fontSize: 16 }}
    />
  );
}
function Primary({ title, busy, disabled, onPress }: { title: string; busy: boolean; disabled: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      disabled={disabled || busy}
      style={{ height: 52, borderRadius: 26, alignItems: "center", justifyContent: "center", backgroundColor: dark.ink, opacity: disabled ? 0.5 : 1 }}
    >
      {busy ? <ActivityIndicator color={dark.bg} /> : <Text style={{ color: dark.bg, fontWeight: "700", fontSize: 16 }}>{title}</Text>}
    </Pressable>
  );
}
function Quiet({ title, onPress }: { title: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={onPress} style={{ minHeight: 44, alignItems: "center", justifyContent: "center" }}>
      <Text style={{ color: dark.muted, fontSize: 15 }}>{title}</Text>
    </Pressable>
  );
}
function Secret({ children }: { children: string }) {
  return (
    <View style={{ borderRadius: 12, padding: 16, backgroundColor: dark.field }}>
      <Text selectable style={{ color: dark.ink, fontSize: 16, lineHeight: 26, letterSpacing: 1, fontVariant: ["tabular-nums"] }}>{children}</Text>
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

/** Sign in with one's own account: email and password, then a second factor.
 * A new account starts with the invitation its owner gave. */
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
      setChallenge(await api.login(email.trim(), password));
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
      <Frame notice="Escribe el código de 6 números de tu app de verificación. Si perdiste el teléfono, usa un código de recuperación." error={error}>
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
        <Text style={{ color: dark.muted }}>2. Crea tu contraseña (12 caracteres o más) y escribe el código que muestra la app.</Text>
        <Input label="Contraseña nueva" value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" maxLength={200} />
        <Input label="Código de 6 números" value={code} onChangeText={setCode} onSubmitEditing={enroll} keyboardType="number-pad" maxLength={7} />
        <Primary title="Crear mi cuenta" busy={busy} disabled={password.length < 12 || code.trim().length < 6} onPress={enroll} />
        <Quiet title="Volver" onPress={() => go("login")} />
      </Frame>
    );
  if (step === "recovery")
    return (
      <Frame title="Códigos de recuperación" notice="Guárdalos en un lugar privado: no se vuelven a mostrar. Cada uno sirve una vez para entrar si pierdes el teléfono." error={error}>
        <Secret>{recovery.join("\n")}</Secret>
        <Primary title="Ya los guardé" busy={false} disabled={false} onPress={onDone} />
      </Frame>
    );
  return (
    <Frame notice={notice || "Entra con tu cuenta."} error={error}>
      <LoginForm formRef={formRef} onSubmit={() => canSignIn && signIn()}>
        <Input label="Correo" nativeID="haki-email" value={email} onChangeText={setEmail} keyboardType="email-address" autoComplete="username" inputMode="email" maxLength={160} autoFocus />
        {/* On the web Enter sends the form, so onSubmitEditing would sign in twice. */}
        <Input label="Contraseña" nativeID="haki-password" value={password} onChangeText={setPassword} onSubmitEditing={web ? undefined : signIn} secureTextEntry autoComplete="current-password" maxLength={200} />
        <Primary title="Continuar" busy={busy} disabled={!canSignIn} onPress={submitLogin} />
      </LoginForm>
      <Quiet title="Tengo una invitación" onPress={() => go("invite")} />
    </Frame>
  );
}

/** Asked right before a delicate action (export, delete for good, accounts). */
export function CodePrompt({ onConfirm, onCancel }: { onConfirm: (code: string) => Promise<void>; onCancel: () => void }) {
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
      style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, zIndex: 1000, justifyContent: "center", padding: 24, backgroundColor: "rgba(0,0,0,0.6)" }}
    >
      <View style={{ gap: 16, width: "100%", maxWidth: 420, alignSelf: "center", borderRadius: 22, padding: 22, backgroundColor: dark.bg }}>
        <Text style={{ fontSize: 20, fontWeight: "700", color: dark.ink }}>Confirma que eres tú</Text>
        <Text style={{ color: dark.muted }}>Escribe el código de 6 números de tu app de verificación.</Text>
        <Input label="Código de verificación" value={code} onChangeText={setCode} onSubmitEditing={confirm} autoFocus keyboardType="number-pad" autoComplete="one-time-code" maxLength={7} />
        {error ? <Text accessibilityRole="alert" style={{ color: dark.error }}>{error}</Text> : null}
        <Primary title="Confirmar" busy={busy} disabled={code.trim().length < 6} onPress={confirm} />
        <Quiet title="Cancelar" onPress={onCancel} />
      </View>
    </View>
  );
}
