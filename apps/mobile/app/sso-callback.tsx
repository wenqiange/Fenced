import { useEffect, useRef, useState } from "react";
import { View, ActivityIndicator, StyleSheet, Platform, Pressable } from "react-native";
import { Text } from "../src/components/ui/Text";
import { router, useLocalSearchParams } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useAuth } from "../src/lib/auth";
import { useTranslation } from "../src/lib/i18n";
import { useThemeColors, useThemedStyles, type ThemeColors } from "../src/lib/theme";
import { useApi } from "../src/lib/api";
import { ensureProfileAfterAuth } from "../src/lib/sync/profile";
import { completeOnboarding, getOnboardingState } from "../src/lib/onboarding-state";

WebBrowser.maybeCompleteAuthSession();

export default function SSOCallbackScreen() {
  const auth = useAuth();
  const t = useThemeColors();
  const styles = useThemedStyles(createStyles);
  const { t: tr } = useTranslation("onboarding");
  const api = useApi();
  const params = useLocalSearchParams<{
    neon_auth_session_verifier?: string;
    error?: string;
    error_description?: string;
  }>();
  const [failed, setFailed] = useState(false);
  const attemptedVerifierRef = useRef<string | null>(null);
  const finishedRef = useRef(false);

  useEffect(() => {
    WebBrowser.maybeCompleteAuthSession();
  }, []);

  useEffect(() => {
    if (!auth.isLoaded || !auth.isSignedIn || finishedRef.current) return;
    finishedRef.current = true;

    void (async () => {
      try {
        const displayName = auth.user?.displayName ?? "You";
        await ensureProfileAfterAuth(api, displayName, auth.user?.email ?? null, {
          timeoutMs: 4000,
        });
      } catch (e) {
        console.warn("[sso-callback] Failed to ensure profile:", e);
      }
      const state = getOnboardingState();
      if (state.completed || state.intent) {
        if (!state.completed) completeOnboarding();
        router.replace("/(tabs)");
      } else {
        router.replace("/(onboarding)/intent");
      }
    })();
  }, [auth.isLoaded, auth.isSignedIn, auth.user, api]);

  useEffect(() => {
    const searchParams =
      Platform.OS === "web" && typeof window !== "undefined"
        ? new URLSearchParams(window.location.search)
        : null;
    const verifier =
      params.neon_auth_session_verifier ||
      searchParams?.get("neon_auth_session_verifier");
    const err =
      params.error_description ||
      params.error ||
      searchParams?.get("error_description") ||
      searchParams?.get("error");

    if (err) {
      console.warn("[sso-callback]", err);
      setFailed(true);
      return;
    }

    if (verifier && !auth.isSignedIn) {
      if (attemptedVerifierRef.current === verifier) return;
      attemptedVerifierRef.current = verifier;
      auth
        .exchangeSessionVerifier(verifier)
        .then((user) => {
          if (!user) {
            setFailed(true);
          }
        })
        .catch((e: unknown) => {
          const msg = e instanceof Error ? e.message : "Failed to complete sign-in";
          console.warn("[sso-callback] exchangeSessionVerifier:", msg);
          setFailed(true);
        });
    } else if (auth.isLoaded && !auth.isSignedIn && !verifier && !attemptedVerifierRef.current) {
      setFailed(true);
    }
  }, [
    auth,
    auth.isLoaded,
    auth.isSignedIn,
    params.error,
    params.error_description,
    params.neon_auth_session_verifier,
  ]);

  return (
    <View style={styles.container}>
      {failed ? (
        <>
          <Text style={styles.errorText} accessibilityRole="alert">{tr("auth.errors.generic")}</Text>
          <Pressable
            style={styles.retryBtn}
            onPress={() => router.replace("/(onboarding)/auth")}
          >
            <Text style={styles.retryText}>{tr("auth.backToSignIn")}</Text>
          </Pressable>
        </>
      ) : (
        <>
          <ActivityIndicator size="large" color={t.accent} />
          <Text style={styles.statusText}>{tr("auth.signingIn")}</Text>
        </>
      )}
    </View>
  );
}

const createStyles = (t: ThemeColors) => StyleSheet.create({
  container: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: t.bg,
    padding: 24,
    gap: 16,
  },
  errorText: {
    color: t.error,
    fontSize: 16,
    textAlign: "center",
    lineHeight: 22,
  },
  retryBtn: {
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: t.primary,
  },
  retryText: {
    color: t.onPrimary,
    fontSize: 15,
    fontWeight: "600",
  },
  statusText: {
    color: t.textMuted,
    fontSize: 14,
  },
});
