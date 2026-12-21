import { useEffect, useRef, useState } from "react";
import { View, ActivityIndicator, StyleSheet, Platform, Text, Pressable } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useAuth } from "../src/lib/auth";
import { useApi } from "../src/lib/api";
import { ensureProfileAfterAuth } from "../src/lib/sync/profile";
import { completeOnboarding, getOnboardingState } from "../src/lib/onboarding-state";

WebBrowser.maybeCompleteAuthSession();

export default function SSOCallbackScreen() {
  const auth = useAuth();
  const api = useApi();
  const params = useLocalSearchParams<{
    neon_auth_session_verifier?: string;
    error?: string;
    error_description?: string;
  }>();
  const [error, setError] = useState<string | null>(null);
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
      setError(err);
      return;
    }

    if (verifier && !auth.isSignedIn) {
      if (attemptedVerifierRef.current === verifier) return;
      attemptedVerifierRef.current = verifier;
      auth
        .exchangeSessionVerifier(verifier)
        .then((user) => {
          if (!user) {
            setError("Sign-in could not be completed. Please try again.");
          }
        })
        .catch((e: unknown) => {
          const msg = e instanceof Error ? e.message : "Failed to complete sign-in";
          console.warn("[sso-callback] exchangeSessionVerifier:", msg);
          setError(msg);
        });
    } else if (auth.isLoaded && !auth.isSignedIn && !verifier && !attemptedVerifierRef.current) {
      setError("Sign-in could not be completed. Please try again.");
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
      {error ? (
        <>
          <Text style={styles.errorText}>{error}</Text>
          <Pressable
            style={styles.retryBtn}
            onPress={() => router.replace("/(onboarding)/auth")}
          >
            <Text style={styles.retryText}>Back to sign in</Text>
          </Pressable>
        </>
      ) : (
        <>
          <ActivityIndicator size="large" color="#6366f1" />
          <Text style={styles.statusText}>Signing you in…</Text>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#0d0f12",
    padding: 24,
    gap: 16,
  },
  errorText: {
    color: "#ef4444",
    fontSize: 16,
    textAlign: "center",
    lineHeight: 22,
  },
  retryBtn: {
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: "#6366f1",
  },
  retryText: {
    color: "#ffffff",
    fontSize: 15,
    fontWeight: "600",
  },
  statusText: {
    color: "#9ca3af",
    fontSize: 14,
  },
});
