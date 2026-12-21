import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Platform } from "react-native";
import Constants, { ExecutionEnvironment } from "expo-constants";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import { markSignedIn, markSignedOut, resetOnboarding } from "./onboarding-state";
import { resetAppState } from "./local-store";

export interface AuthUser {
  id: string;
  authId: string;
  displayName: string;
  email: string | null;
}

interface AuthContextValue {
  mode: "neon" | "dev";
  isLoaded: boolean;
  isSignedIn: boolean;
  user: AuthUser | null;
  getToken: () => Promise<string | null>;
  signInDev: (displayName?: string) => void;
  signInWithPassword: (email: string, password: string) => Promise<void>;
  signUpWithPassword: (
    email: string,
    password: string
  ) => Promise<{ needsEmailConfirm: boolean }>;
  requestPasswordReset: (email: string) => Promise<void>;
  resetPassword: (token: string, newPassword: string) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  exchangeSessionVerifier: (verifier: string) => Promise<AuthUser | null>;
  signOut: () => Promise<void>;
}

interface NeonUserPayload {
  id: string;
  email?: string | null;
  name?: string | null;
  emailVerified?: boolean;
}

interface NeonSessionResponse {
  session?: unknown;
  user?: NeonUserPayload | null;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const NEON_AUTH_URL =
  process.env.EXPO_PUBLIC_NEON_AUTH_URL?.trim().replace(/\/+$/, "") || null;
const DEV_USER_ID = "dev-user-local";
const NATIVE_RETURN_URL = "fenced://sso-callback";
const VERIFIER_PARAM = "neon_auth_session_verifier";
const TOKEN_REFRESH_BUFFER_MS = 60_000;
const TOKEN_FALLBACK_TTL_MS = 10 * 60_000;
const USER_CACHE_KEY = "fenced.auth.user";
// Neon Auth only accepts https callbacks and origins it trusts, so native uses the deployed API.
const NATIVE_ORIGIN = "https://fenced-api.onrender.com";
/** Reset links open here when the request came from a phone app. */
const WEB_ORIGIN = "https://fenced-web.onrender.com";

// React Native sends no Origin; Neon Auth 403s cookie-bearing requests without one.
function authFetch(url: string, init: RequestInit = {}) {
  return fetch(url, {
    ...init,
    credentials: "include",
    headers: {
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...(Platform.OS !== "web" ? { Origin: NATIVE_ORIGIN } : {}),
    },
  });
}

export function isNeonAuthConfigured() {
  return NEON_AUTH_URL !== null;
}

function toAuthUser(user: NeonUserPayload): AuthUser {
  const email = user.email ?? null;
  return {
    id: user.id,
    authId: user.id,
    displayName: user.name?.trim() || email?.split("@")[0] || "You",
    email,
  };
}

function decodeBase64Url(input: string): string {
  const base64 = input.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");
  if (typeof atob === "function") {
    return atob(padded);
  }
  const alphabet =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  let bits = 0;
  let value = 0;
  let out = "";
  for (let i = 0; i < padded.length; i++) {
    const ch = padded[i];
    if (ch === "=") break;
    const idx = alphabet.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 6) | idx;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out += String.fromCharCode((value >>> bits) & 0xff);
    }
  }
  return out;
}

function getJwtExpiryMs(jwt: string): number | null {
  try {
    const parts = jwt.split(".");
    if (parts.length !== 3) return null;
    const payload = JSON.parse(decodeBase64Url(parts[1])) as { exp?: unknown };
    if (typeof payload.exp === "number" && Number.isFinite(payload.exp)) {
      return payload.exp * 1000;
    }
    return null;
  } catch {
    return null;
  }
}

async function extractErrorMessage(
  res: Response,
  fallback: string
): Promise<string> {
  try {
    const text = await res.text();
    if (!text) return fallback;
    const parsed = JSON.parse(text) as {
      message?: unknown;
      error?: unknown;
    };
    if (typeof parsed.message === "string" && parsed.message.trim()) {
      return parsed.message;
    }
    if (
      parsed.error &&
      typeof parsed.error === "object" &&
      "message" in parsed.error &&
      typeof (parsed.error as { message?: unknown }).message === "string"
    ) {
      return (parsed.error as { message: string }).message;
    }
    if (typeof parsed.error === "string" && parsed.error.trim()) {
      return parsed.error;
    }
    return fallback;
  } catch {
    return fallback;
  }
}

/** `code` is Better Auth's machine-readable reason; screens translate it. */
export class AuthError extends Error {
  constructor(
    message: string,
    readonly code: string | null,
  ) {
    super(message);
  }
}

async function authError(res: Response, fallback: string): Promise<AuthError> {
  const code = await res
    .clone()
    .json()
    .then((body: { code?: unknown } | null) => (typeof body?.code === "string" ? body.code : null))
    .catch(() => null);
  return new AuthError(await extractErrorMessage(res, fallback), code);
}

function stripWebVerifierParam() {
  if (Platform.OS !== "web" || typeof window === "undefined") return;
  try {
    const url = new URL(window.location.href);
    if (!url.searchParams.has(VERIFIER_PARAM)) return;
    url.searchParams.delete(VERIFIER_PARAM);
    window.history.replaceState(
      window.history.state,
      "",
      `${url.pathname}${url.search}${url.hash}`
    );
  } catch {
    // Ignore history errors in restricted browser environments.
  }
}

function extractVerifierFromUrl(rawUrl: string): string | null {
  try {
    const direct = new URL(rawUrl).searchParams.get(VERIFIER_PARAM);
    if (direct) return direct;
  } catch {
    // Fall through to expo-linking parser for custom scheme URLs.
  }
  const parsed = Linking.parse(rawUrl).queryParams?.[VERIFIER_PARAM];
  return typeof parsed === "string" && parsed.trim() ? parsed.trim() : null;
}

// Deduplicates concurrent one-time verifier exchanges (e.g. StrictMode double
// effects or provider boot + /sso-callback screen mounting together).
const inflightVerifiers = new Map<string, Promise<AuthUser | null>>();

function NeonAuthProvider({ children }: { children: ReactNode }) {
  const baseUrl = NEON_AUTH_URL!;
  const [isLoaded, setIsLoaded] = useState(false);
  const [user, setUserState] = useState<AuthUser | null>(null);
  const userRef = useRef<AuthUser | null>(null);
  const tokenCacheRef = useRef<{ token: string; expiresAtMs: number } | null>(
    null
  );
  const tokenPromiseRef = useRef<Promise<string | null> | null>(null);

  const setUser = useCallback((next: AuthUser | null) => {
    userRef.current = next;
    tokenCacheRef.current = null;
    tokenPromiseRef.current = null;
    setUserState(next);
    // Cached so a cold start without network does not look signed out.
    void (next
      ? AsyncStorage.setItem(USER_CACHE_KEY, JSON.stringify(next))
      : AsyncStorage.removeItem(USER_CACHE_KEY)
    ).catch(() => {});
  }, []);

  const fetchSession = useCallback(
    async (verifier?: string | null): Promise<AuthUser | null> => {
      const endpoint = verifier
        ? `${baseUrl}/get-session?${new URLSearchParams({ [VERIFIER_PARAM]: verifier }).toString()}`
        : `${baseUrl}/get-session`;
      const res = await authFetch(endpoint);
      if (!res.ok) {
        if (verifier) {
          throw new Error(
            await extractErrorMessage(res, "Failed to complete social sign-in")
          );
        }
        throw new Error(`Session check failed (${res.status})`);
      }
      const data = (await res.json()) as NeonSessionResponse | null;
      const nextUser = data?.user ? toAuthUser(data.user) : null;
      setUser(nextUser);
      return nextUser;
    },
    [baseUrl, setUser]
  );

  const exchangeSessionVerifier = useCallback(
    async (verifier: string): Promise<AuthUser | null> => {
      const trimmed = verifier.trim();
      if (!trimmed) return null;

      const existing = inflightVerifiers.get(trimmed);
      if (existing) {
        const result = await existing;
        if (result) setUser(result);
        return result;
      }

      const promise = (async () => {
        try {
          return await fetchSession(trimmed);
        } finally {
          stripWebVerifierParam();
          inflightVerifiers.delete(trimmed);
        }
      })();

      inflightVerifiers.set(trimmed, promise);
      return promise;
    },
    [fetchSession, setUser]
  );

  useEffect(() => {
    let mounted = true;
    const timeout = setTimeout(() => {
      if (mounted) setIsLoaded(true);
    }, 5000);

    const webVerifier =
      Platform.OS === "web" && typeof window !== "undefined"
        ? new URLSearchParams(window.location.search).get(VERIFIER_PARAM)
        : null;

    // A stale verifier must not hide a still-valid session.
    const boot = webVerifier
      ? exchangeSessionVerifier(webVerifier).catch(() => fetchSession())
      : fetchSession();

    void boot
      .catch(async (err) => {
        const cached = await AsyncStorage.getItem(USER_CACHE_KEY).catch(() => null);
        if (mounted && cached) setUser(JSON.parse(cached) as AuthUser);
        console.warn("[auth] session restore error:", err);
      })
      .finally(() => {
        if (mounted) {
          clearTimeout(timeout);
          setIsLoaded(true);
        }
      });

    return () => {
      mounted = false;
      clearTimeout(timeout);
    };
  }, [exchangeSessionVerifier, fetchSession, setUser]);

  useEffect(() => {
    if (user) markSignedIn(user.displayName);
  }, [user]);

  const getToken = useCallback(async (): Promise<string | null> => {
    if (!userRef.current) return null;

    const cached = tokenCacheRef.current;
    if (cached && Date.now() + TOKEN_REFRESH_BUFFER_MS < cached.expiresAtMs) {
      return cached.token;
    }

    if (tokenPromiseRef.current) {
      return tokenPromiseRef.current;
    }

    const promise = (async () => {
      try {
        const res = await authFetch(`${baseUrl}/token`);
        if (!res.ok) {
          tokenCacheRef.current = null;
          return null;
        }
        const data = (await res.json()) as { token?: string } | null;
        if (!data?.token) {
          tokenCacheRef.current = null;
          return null;
        }
        const expiresAtMs =
          getJwtExpiryMs(data.token) ?? Date.now() + TOKEN_FALLBACK_TTL_MS;
        tokenCacheRef.current = { token: data.token, expiresAtMs };
        return data.token;
      } catch (err) {
        console.warn("[auth] failed to fetch JWT:", err);
        return null;
      } finally {
        tokenPromiseRef.current = null;
      }
    })();

    tokenPromiseRef.current = promise;
    return promise;
  }, [baseUrl]);

  const value = useMemo<AuthContextValue>(
    () => ({
      mode: "neon",
      isLoaded,
      isSignedIn: !!user,
      user,
      getToken,
      signInDev: () =>
        console.warn(
          "signInDev is only available without EXPO_PUBLIC_NEON_AUTH_URL"
        ),
      signInWithPassword: async (email, password) => {
        const res = await authFetch(`${baseUrl}/sign-in/email`, {
          method: "POST",
          body: JSON.stringify({ email, password }),
        });
        if (!res.ok) {
          throw await authError(res, "Invalid email or password");
        }
        const data = (await res.json()) as { user?: NeonUserPayload } | null;
        if (data?.user) {
          setUser(toAuthUser(data.user));
        } else {
          await fetchSession();
        }
      },
      signUpWithPassword: async (email, password) => {
        const name = email.split("@")[0]?.trim() || "User";
        const res = await authFetch(`${baseUrl}/sign-up/email`, {
          method: "POST",
          body: JSON.stringify({ email, password, name }),
        });
        if (!res.ok) {
          throw await authError(res, "Could not create account");
        }
        const data = (await res.json()) as {
          token?: string | null;
          user?: NeonUserPayload;
        } | null;
        if (data?.token && data?.user) {
          setUser(toAuthUser(data.user));
          return { needsEmailConfirm: false };
        }
        return { needsEmailConfirm: true };
      },
      requestPasswordReset: async (email) => {
        const res = await authFetch(`${baseUrl}/request-password-reset`, {
          method: "POST",
          body: JSON.stringify({
            email,
            redirectTo: `${Platform.OS === "web" ? window.location.origin : WEB_ORIGIN}/auth`,
          }),
        });
        if (!res.ok) throw await authError(res, "Could not send the reset link");
      },
      resetPassword: async (token, newPassword) => {
        const res = await authFetch(`${baseUrl}/reset-password`, {
          method: "POST",
          body: JSON.stringify({ token, newPassword }),
        });
        if (!res.ok) throw await authError(res, "Could not save the password");
      },
      signInWithGoogle: async () => {
        if (Platform.OS === "web") {
          const callbackURL =
            typeof window !== "undefined"
              ? `${window.location.origin}/sso-callback`
              : Linking.createURL("sso-callback");
          const res = await authFetch(`${baseUrl}/sign-in/social`, {
            method: "POST",
            body: JSON.stringify({
              provider: "google",
              callbackURL,
              errorCallbackURL: callbackURL,
              disableRedirect: true,
            }),
          });
          if (!res.ok) {
            throw new Error(
              await extractErrorMessage(res, "Could not start Google sign-in")
            );
          }
          const data = (await res.json()) as { url?: string } | null;
          if (!data?.url) {
            throw new Error("Google sign-in did not return an authorization URL");
          }
          if (typeof window !== "undefined") {
            window.location.href = data.url;
          }
          return;
        }

        // Expo Go registers only `exp://`, not the fixed `fenced://` scheme
        // that `/auth/native-return` bounces to.
        if (
          Constants.executionEnvironment ===
          ExecutionEnvironment.StoreClient
        ) {
          throw new Error(
            "Google sign-in requires a development or production build (fenced:// scheme). Use email and password in Expo Go."
          );
        }

        const callbackURL = `${NATIVE_ORIGIN}/auth/native-return`;

        // Initiate from the app so the native cookie jar holds the
        // session_challenge cookie required when exchanging the verifier.
        const res = await authFetch(`${baseUrl}/sign-in/social`, {
          method: "POST",
          body: JSON.stringify({
            provider: "google",
            callbackURL,
            errorCallbackURL: callbackURL,
            disableRedirect: true,
          }),
        });
        if (!res.ok) {
          throw new Error(
            await extractErrorMessage(res, "Could not start Google sign-in")
          );
        }
        const data = (await res.json()) as { url?: string } | null;
        if (!data?.url) {
          throw new Error("Google sign-in did not return an authorization URL");
        }

        const browserRes = await WebBrowser.openAuthSessionAsync(
          data.url,
          NATIVE_RETURN_URL
        );
        if (browserRes.type !== "success") return;

        const verifier = extractVerifierFromUrl(browserRes.url);
        if (!verifier) {
          const reason = Linking.parse(browserRes.url).queryParams?.error;
          if (reason) throw new Error(`Google sign-in failed: ${reason}`);
          throw new Error("Google sign-in returned no session verifier");
        }
        const signedInUser = await exchangeSessionVerifier(verifier);
        if (!signedInUser) {
          throw new Error("Could not establish session after Google sign-in");
        }
      },
      exchangeSessionVerifier,
      signOut: async () => {
        // Throws on failure: wiping locally while the cookie survives would sign the same user back in.
        const res = await authFetch(`${baseUrl}/sign-out`, { method: "POST", body: "{}" });
        if (!res.ok) throw new Error(await extractErrorMessage(res, "Could not sign out"));
        setUser(null);
        markSignedOut();
        await resetAppState();
        await resetOnboarding();
      },
    }),
    [baseUrl, exchangeSessionVerifier, fetchSession, getToken, isLoaded, setUser, user]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

function DevAuthProvider({ children }: { children: ReactNode }) {
  const [isLoaded, setIsLoaded] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);

  useEffect(() => {
    setIsLoaded(true);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      mode: "dev",
      isLoaded,
      isSignedIn: !!user,
      user,
      getToken: async () => (user ? `dev:${user.authId}` : null),
      signInDev: (displayName = "Dev user") => {
        setUser({
          id: DEV_USER_ID,
          authId: DEV_USER_ID,
          displayName,
          email: "dev@fenced.local",
        });
        markSignedIn(displayName);
      },
      signInWithPassword: async () => {},
      signUpWithPassword: async () => ({ needsEmailConfirm: false }),
      requestPasswordReset: async () => {},
      resetPassword: async () => {},
      signInWithGoogle: async () => {},
      exchangeSessionVerifier: async () => null,
      signOut: async () => {
        setUser(null);
        markSignedOut();
        await resetAppState();
        await resetOnboarding();
      },
    }),
    [isLoaded, user]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  return NEON_AUTH_URL ? (
    <NeonAuthProvider>{children}</NeonAuthProvider>
  ) : (
    <DevAuthProvider>{children}</DevAuthProvider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
