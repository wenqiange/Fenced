import {
  View,
  StyleSheet,
  Pressable,
  TextInput,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from "react-native";
import { Text } from "../../src/components/ui/Text";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { AuthError, useAuth, isNeonAuthConfigured } from "../../src/lib/auth";
import { useApi } from "../../src/lib/api";
import { resolveApiBaseUrl } from "../../src/lib/api-url";
import { ensureProfileAfterAuth } from "../../src/lib/sync/profile";
import { useTranslation } from "../../src/lib/i18n";
import { completeOnboarding, getOnboardingState } from "../../src/lib/onboarding-state";
import { useThemeColors, useThemedStyles, type ThemeColors } from "../../src/lib/theme";

type Mode = "sign-in" | "sign-up" | "forgot" | "reset";

const TITLE_KEYS = {
  "sign-in": "auth.titleSignIn",
  "sign-up": "auth.titleSignUp",
  forgot: "auth.titleForgot",
  reset: "auth.titleReset",
} as const;

const SUBMIT_KEYS = {
  "sign-in": "auth.signIn",
  "sign-up": "auth.signUp",
  forgot: "auth.sendLink",
  reset: "auth.savePassword",
} as const;

function errorKey(err: unknown) {
  switch (err instanceof AuthError ? err.code : null) {
    case "INVALID_EMAIL_OR_PASSWORD":
      return "auth.errors.credentials";
    case "USER_ALREADY_EXISTS":
    case "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL":
      return "auth.errors.exists";
    case "PASSWORD_TOO_SHORT":
      return "auth.errors.shortPassword";
    case "INVALID_EMAIL":
      return "auth.errors.invalidEmail";
    case "INVALID_TOKEN":
      return "auth.errors.expiredLink";
    default:
      return "auth.errors.generic";
  }
}

function DevAuthScreen() {
  const t = useThemeColors();
  const styles = useThemedStyles(createStyles);
  const auth = useAuth();
  const api = useApi();
  const [busy, setBusy] = useState(false);

  async function continueDev(displayName = "Dev user") {
    setBusy(true);
    auth.signInDev(displayName);
    await ensureProfileAfterAuth(api, displayName, "dev@fenced.local");
    setBusy(false);
    const state = getOnboardingState();
    if (state.completed || state.intent) {
      if (!state.completed) completeOnboarding();
      router.replace("/(tabs)");
    } else {
      router.push("/(onboarding)/intent");
    }
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.content}>
        <Text style={styles.brand}>Fenced</Text>
        <Text style={styles.title}>Sign in to continue</Text>
        <Text style={styles.subtitle}>
          Neon Auth isn&apos;t configured — continue with local dev sign-in for now.
        </Text>

        <Pressable accessibilityRole="button"
          style={styles.primary}
          onPress={() => void continueDev("Dev user")}
          disabled={busy}
        >
          {busy ? (
            <ActivityIndicator color={t.onPrimary} />
          ) : (
            <Text style={styles.primaryText}>Continue as local user</Text>
          )}
        </Pressable>

        <Text style={styles.devHint}>
          Set EXPO_PUBLIC_NEON_AUTH_URL to enable real auth.
        </Text>
      </View>
    </SafeAreaView>
  );
}

function NeonAuthScreen() {
  const t = useThemeColors();
  const styles = useThemedStyles(createStyles);
  const auth = useAuth();
  const api = useApi();

  const { t: tr } = useTranslation(["onboarding", "common"]);
  // Reset emails come back here with ?token=, or ?error= once expired.
  const { token, error: linkError } = useLocalSearchParams<{ token?: string; error?: string }>();
  const [mode, setMode] = useState<Mode>(token ? "reset" : linkError ? "forgot" : "sign-in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(linkError ? tr("auth.errors.expiredLink") : null);
  const [notice, setNotice] = useState<string | null>(null);
  const [finishing, setFinishing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const finishedRef = useRef(false);

  const busy = finishing || submitting;

  // Wake the API early (e.g. Render free-tier cold start) while the user signs in.
  useEffect(() => {
    const baseUrl = resolveApiBaseUrl().replace(/\/+$/, "");
    void fetch(`${baseUrl}/health`).catch(() => {});
  }, []);

  useEffect(() => {
    if (!auth.isLoaded || !auth.isSignedIn || finishedRef.current || mode === "reset") return;
    finishedRef.current = true;
    void (async () => {
      try {
        setFinishing(true);
        const displayName = auth.user?.displayName ?? "You";
        try {
          await ensureProfileAfterAuth(api, displayName, auth.user?.email ?? null, {
            timeoutMs: 4000,
          });
        } catch (e) {
          console.warn("[auth] Failed to ensure profile:", e);
        }
        const state = getOnboardingState();
        if (state.completed || state.intent) {
          if (!state.completed) completeOnboarding();
          router.replace("/(tabs)");
        } else {
          router.push("/(onboarding)/intent");
        }
      } catch {
        finishedRef.current = false;
        setError(tr("auth.errors.generic"));
        setFinishing(false);
      }
    })();
  }, [auth.isLoaded, auth.isSignedIn, auth.user, api, tr, mode]);

  async function run(action: () => Promise<void>) {
    setError(null);
    setNotice(null);
    setSubmitting(true);
    try {
      await action();
    } catch (err) {
      console.warn("[auth]", err);
      setError(tr(errorKey(err)));
    } finally {
      setSubmitting(false);
    }
  }

  const handleSubmit = () =>
    run(async () => {
      if (mode === "sign-in") {
        await auth.signInWithPassword(email.trim(), password);
      } else if (mode === "forgot") {
        await auth.requestPasswordReset(email.trim());
        setNotice(tr("auth.linkSent"));
      } else if (mode === "reset") {
        await auth.resetPassword(token ?? "", password);
        setPassword("");
        setMode("sign-in");
        setNotice(tr("auth.passwordSaved"));
      } else {
        const { needsEmailConfirm } = await auth.signUpWithPassword(email.trim(), password);
        if (needsEmailConfirm) setNotice(tr("auth.confirmEmail"));
      }
    });

  if (!auth.isLoaded || (auth.isSignedIn && finishing)) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.content}>
          <ActivityIndicator color={t.accent} size="large" />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          {router.canGoBack() && (
            <Pressable accessibilityRole="button"
              style={{ paddingVertical: 8, marginBottom: 12, alignSelf: "flex-start" }}
              onPress={() => router.back()}
            >
              <Text style={{ color: t.accent, fontSize: 16, fontWeight: "600" }}>← {tr("common:back")}</Text>
            </Pressable>
          )}

          <Text style={styles.brand}>Fenced</Text>
          <Text style={styles.title}>
            {tr(TITLE_KEYS[mode])}
          </Text>
          <Text style={styles.subtitle}>
            {tr(mode === "forgot" ? "auth.forgotSubtitle" : "auth.subtitle")}
          </Text>

          {mode !== "reset" && <TextInput
            style={styles.input}
            value={email}
            onChangeText={setEmail}
            placeholder={tr("auth.email")}
            accessibilityLabel={tr("auth.email")}
            placeholderTextColor={t.textMuted}
            autoCapitalize="none"
            keyboardType="email-address"
            autoComplete="email"
          />}
          {mode !== "forgot" && <TextInput
            style={styles.input}
            value={password}
            onChangeText={setPassword}
            placeholder={tr(mode === "reset" ? "auth.newPassword" : "auth.password")}
            accessibilityLabel={tr(mode === "reset" ? "auth.newPassword" : "auth.password")}
            placeholderTextColor={t.textMuted}
            secureTextEntry
            autoComplete={mode === "sign-in" ? "password" : "new-password"}
            onSubmitEditing={() => void handleSubmit()}
          />}
          <Pressable accessibilityRole="button"
            style={[styles.primary, busy && styles.disabled]}
            onPress={() => void handleSubmit()}
            disabled={busy || (mode !== "reset" && !email.trim()) || (mode !== "forgot" && !password)}
          >
            {busy ? (
              <ActivityIndicator color={t.onPrimary} />
            ) : (
              <Text style={styles.primaryText}>
                {tr(SUBMIT_KEYS[mode])}
              </Text>
            )}
          </Pressable>

          {mode === "sign-in" && (
            <Pressable accessibilityRole="button"
              style={styles.linkBtn}
              onPress={() => {
                setMode("forgot");
                setError(null);
                setNotice(null);
              }}
            >
              <Text style={styles.linkText}>{tr("auth.forgot")}</Text>
            </Pressable>
          )}

          <Pressable accessibilityRole="button"
            style={[styles.secondary, busy && styles.disabled]}
            onPress={() => void run(auth.signInWithGoogle)}
            disabled={busy}
          >
            <Text style={styles.linkText}>{tr("auth.google")}</Text>
          </Pressable>

          <Pressable accessibilityRole="button"
            style={styles.linkBtn}
            onPress={() => {
              setMode(mode === "sign-in" ? "sign-up" : "sign-in");
              setError(null);
              setNotice(null);
            }}
          >
            <Text style={styles.linkText}>
              {tr(mode === "sign-in" ? "auth.toSignUp" : "auth.toSignIn")}
            </Text>
          </Pressable>

          <Pressable accessibilityRole="button"
            style={{ marginTop: 16, paddingVertical: 10, alignItems: "center" }}
            onPress={() => {
              const state = getOnboardingState();
              if (state.completed) {
                router.replace("/(tabs)");
              } else {
                router.push("/(onboarding)/intent");
              }
            }}
          >
            <Text style={{ color: t.textMuted, fontSize: 14 }}>
              {tr("auth.practice")}
            </Text>
          </Pressable>

          {notice ? <Text style={styles.subtitle} accessibilityLiveRegion="polite">{notice}</Text> : null}
          {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export default function AuthScreen() {
  return isNeonAuthConfigured() ? <NeonAuthScreen /> : <DevAuthScreen />;
}

const createStyles = (t: ThemeColors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: t.bg },
    content: {
      flexGrow: 1,
      justifyContent: "center",
      padding: 24,
    },
    brand: {
      fontSize: 18,
      fontWeight: "700",
      color: t.accent,
      letterSpacing: 1,
      marginBottom: 20,
    },
    title: { fontSize: 28, fontWeight: "700", color: t.text },
    subtitle: {
      fontSize: 15,
      color: t.textMuted,
      marginTop: 10,
      lineHeight: 22,
      marginBottom: 28,
    },
    input: {
      backgroundColor: t.surface,
      borderRadius: 14,
      paddingHorizontal: 16,
      paddingVertical: 14,
      fontSize: 16,
      color: t.text,
      marginBottom: 12,
      borderWidth: 1,
      borderColor: t.borderStrong,
    },
    primary: {
      backgroundColor: t.primary,
      borderRadius: 14,
      paddingVertical: 16,
      alignItems: "center",
      marginTop: 4,
    },
    primaryText: { color: t.onPrimary, fontWeight: "700", fontSize: 16 },
    disabled: { opacity: 0.6 },
    secondary: {
      borderRadius: 14,
      paddingVertical: 14,
      alignItems: "center",
      marginTop: 12,
      borderWidth: 1,
      borderColor: t.borderStrong,
    },
    linkBtn: { alignItems: "center", paddingVertical: 14 },
    linkText: { fontSize: 15, fontWeight: "600", color: t.accent },
    error: {
      marginTop: 12,
      color: t.error,
      fontSize: 14,
      textAlign: "center",
      lineHeight: 20,
    },
    devHint: {
      marginTop: 24,
      fontSize: 13,
      color: t.textMuted,
      textAlign: "center",
      lineHeight: 18,
      backgroundColor: t.accentSoft,
      padding: 12,
      borderRadius: 12,
    },
  });
