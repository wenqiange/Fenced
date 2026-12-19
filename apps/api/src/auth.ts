import {
  createRemoteJWKSet,
  jwtVerify,
  type JWTVerifyGetKey,
  type CryptoKey,
  type KeyObject,
  type JWK,
} from "jose";
import type { MiddlewareHandler } from "hono";
import type { AppVariables } from "./trpc/context";

export interface NeonAuthConfig {
  baseUrl: string;
  origin: string;
  jwksUrl: string;
}

export interface NeonAuthClaims {
  sub: string;
  email?: string;
  name?: string;
  emailVerified?: boolean;
}

type VerifyKey = JWTVerifyGetKey | CryptoKey | KeyObject | JWK | Uint8Array;

let cachedJwksUrl: string | null = null;
let cachedJwks: JWTVerifyGetKey | null = null;

export function getNeonAuthConfig(
  rawBaseUrl: string | undefined = process.env.NEON_AUTH_BASE_URL
): NeonAuthConfig | null {
  const trimmed = rawBaseUrl?.trim();
  if (!trimmed) return null;

  const baseUrl = trimmed.replace(/\/+$/, "");
  let parsed: URL;
  try {
    parsed = new URL(baseUrl);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return null;
  }

  return {
    baseUrl,
    origin: parsed.origin,
    jwksUrl: `${baseUrl}/.well-known/jwks.json`,
  };
}

function getRemoteJwks(jwksUrl: string): JWTVerifyGetKey {
  if (cachedJwks && cachedJwksUrl === jwksUrl) {
    return cachedJwks;
  }
  cachedJwksUrl = jwksUrl;
  cachedJwks = createRemoteJWKSet(new URL(jwksUrl));
  return cachedJwks;
}

export async function verifyNeonAuthToken(
  token: string,
  options: {
    keySet: VerifyKey;
    issuer: string;
    audience: string;
  }
): Promise<NeonAuthClaims> {
  const { payload } = await jwtVerify(token, options.keySet as JWTVerifyGetKey, {
    algorithms: ["EdDSA"],
    issuer: options.issuer,
    audience: options.audience,
  });

  if (typeof payload.sub !== "string" || payload.sub.trim().length === 0) {
    throw new Error("JWT missing valid sub claim");
  }

  return {
    sub: payload.sub,
    email: typeof payload.email === "string" ? payload.email : undefined,
    name: typeof payload.name === "string" ? payload.name : undefined,
    emailVerified:
      typeof payload.emailVerified === "boolean"
        ? payload.emailVerified
        : undefined,
  };
}

/**
 * Resolves Authorization Bearer → authId (Neon Auth user id).
 * Supports:
 * - `dev:<id>` local scaffold tokens (rejected in production)
 * - Neon Auth JWTs (EdDSA), verified locally against the branch JWKS
 */
export const resolveAuth: MiddlewareHandler<{
  Variables: AppVariables;
}> = async (c, next) => {
  const header = c.req.header("authorization");
  const token = header?.startsWith("Bearer ")
    ? header.slice("Bearer ".length).trim()
    : "";
  if (!token) {
    await next();
    return;
  }

  const isProd =
    process.env.NODE_ENV === "production" ||
    process.env.VERCEL_ENV === "production";

  if (token.startsWith("dev:")) {
    if (!isProd) {
      const devId = token.slice("dev:".length) || "dev-user-local";
      c.set("authId", devId);
      console.info(
        `[auth] Dev token active for authId '${devId}' on ${c.req.path}`
      );
    } else {
      console.warn(
        `[auth] SECURITY WARNING: Rejected dev token in production on ${c.req.path}`
      );
    }
    await next();
    return;
  }

  const config = getNeonAuthConfig();
  if (!config) {
    console.warn(
      "[auth] Bearer token received but NEON_AUTH_BASE_URL is unset or invalid"
    );
    await next();
    return;
  }

  try {
    const claims = await verifyNeonAuthToken(token, {
      keySet: getRemoteJwks(config.jwksUrl),
      issuer: config.origin,
      audience: config.origin,
    });
    c.set("authId", claims.sub);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    console.warn("[auth] Neon Auth token verification failed:", message);
  }

  await next();
};
