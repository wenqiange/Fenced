import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { Hono } from "hono";
import {
  SignJWT,
  createLocalJWKSet,
  exportJWK,
  generateKeyPair,
} from "jose";
import {
  getNeonAuthConfig,
  resolveAuth,
  verifyNeonAuthToken,
} from "../auth";
import { app } from "../app";
import type { AppVariables } from "../trpc/context";

const TEST_BASE_URL =
  "https://ep-example-test.neonauth.c-10.eu-central-1.aws.neon.tech/fenced/auth";
const TEST_ORIGIN =
  "https://ep-example-test.neonauth.c-10.eu-central-1.aws.neon.tech";

describe("getNeonAuthConfig", () => {
  it("extracts origin (without path) and JWKS URL, stripping trailing slashes", () => {
    const config = getNeonAuthConfig(`${TEST_BASE_URL}///`);
    assert.deepEqual(config, {
      baseUrl: TEST_BASE_URL,
      origin: TEST_ORIGIN,
      jwksUrl: `${TEST_BASE_URL}/.well-known/jwks.json`,
    });
  });

  it("returns null for empty or invalid URLs", () => {
    const prev = process.env.NEON_AUTH_BASE_URL;
    try {
      delete process.env.NEON_AUTH_BASE_URL;
      assert.equal(getNeonAuthConfig(), null);
    } finally {
      if (prev === undefined) delete process.env.NEON_AUTH_BASE_URL;
      else process.env.NEON_AUTH_BASE_URL = prev;
    }
    assert.equal(getNeonAuthConfig(""), null);
    assert.equal(getNeonAuthConfig("   "), null);
    assert.equal(getNeonAuthConfig("not-a-url"), null);
    assert.equal(getNeonAuthConfig("fenced://auth"), null);
  });
});

describe("verifyNeonAuthToken (EdDSA / JWKS)", async () => {
  const { publicKey, privateKey } = await generateKeyPair("EdDSA", {
    crv: "Ed25519",
  });
  const publicJwk = await exportJWK(publicKey);
  publicJwk.kid = "test-ed25519-key";
  publicJwk.alg = "EdDSA";

  const localJwks = createLocalJWKSet({ keys: [publicJwk] });

  async function signToken(
    overrides: {
      sub?: string;
      iss?: string;
      aud?: string;
      exp?: string | number;
      key?: typeof privateKey;
      kid?: string;
    } = {}
  ) {
    const builder = new SignJWT({
      email: "alice@example.com",
      name: "Alice",
      emailVerified: true,
    })
      .setProtectedHeader({
        alg: "EdDSA",
        kid: overrides.kid ?? "test-ed25519-key",
      })
      .setIssuedAt()
      .setIssuer(overrides.iss ?? TEST_ORIGIN)
      .setAudience(overrides.aud ?? TEST_ORIGIN)
      .setExpirationTime(overrides.exp ?? "15m");

    if (overrides.sub !== "") {
      builder.setSubject(
        overrides.sub ?? "11111111-2222-4333-8444-555555555555"
      );
    }

    return builder.sign(overrides.key ?? privateKey);
  }

  it("accepts a valid EdDSA JWT matching issuer and audience", async () => {
    const token = await signToken();
    const claims = await verifyNeonAuthToken(token, {
      keySet: localJwks,
      issuer: TEST_ORIGIN,
      audience: TEST_ORIGIN,
    });
    assert.equal(claims.sub, "11111111-2222-4333-8444-555555555555");
    assert.equal(claims.email, "alice@example.com");
    assert.equal(claims.name, "Alice");
    assert.equal(claims.emailVerified, true);
  });

  it("rejects a JWT with the wrong issuer", async () => {
    const token = await signToken({ iss: "https://evil.example.com" });
    await assert.rejects(
      () =>
        verifyNeonAuthToken(token, {
          keySet: localJwks,
          issuer: TEST_ORIGIN,
          audience: TEST_ORIGIN,
        }),
      /iss/i
    );
  });

  it("rejects a JWT whose issuer includes the path instead of origin", async () => {
    const token = await signToken({ iss: TEST_BASE_URL });
    await assert.rejects(
      () =>
        verifyNeonAuthToken(token, {
          keySet: localJwks,
          issuer: TEST_ORIGIN,
          audience: TEST_ORIGIN,
        }),
      /iss/i
    );
  });

  it("rejects a JWT with the wrong audience", async () => {
    const token = await signToken({ aud: "https://other.example.com" });
    await assert.rejects(
      () =>
        verifyNeonAuthToken(token, {
          keySet: localJwks,
          issuer: TEST_ORIGIN,
          audience: TEST_ORIGIN,
        }),
      /aud/i
    );
  });

  it("rejects an expired JWT", async () => {
    const expiredAt = Math.floor(Date.now() / 1000) - 60;
    const token = await signToken({ exp: expiredAt });
    await assert.rejects(
      () =>
        verifyNeonAuthToken(token, {
          keySet: localJwks,
          issuer: TEST_ORIGIN,
          audience: TEST_ORIGIN,
        }),
      /exp/i
    );
  });

  it("rejects a JWT signed with a different key (bad signature)", async () => {
    const other = await generateKeyPair("EdDSA", { crv: "Ed25519" });
    const token = await signToken({ key: other.privateKey });
    await assert.rejects(() =>
      verifyNeonAuthToken(token, {
        keySet: localJwks,
        issuer: TEST_ORIGIN,
        audience: TEST_ORIGIN,
      })
    );
  });

  it("rejects a JWT with a tampered payload", async () => {
    const token = await signToken();
    const parts = token.split(".");
    const tamperedPayload = Buffer.from(
      JSON.stringify({
        sub: "99999999-9999-4999-8999-999999999999",
        iss: TEST_ORIGIN,
        aud: TEST_ORIGIN,
        exp: Math.floor(Date.now() / 1000) + 900,
      })
    ).toString("base64url");
    const tampered = `${parts[0]}.${tamperedPayload}.${parts[2]}`;
    await assert.rejects(() =>
      verifyNeonAuthToken(tampered, {
        keySet: localJwks,
        issuer: TEST_ORIGIN,
        audience: TEST_ORIGIN,
      })
    );
  });

  it("rejects non-EdDSA algorithms (e.g. HS256)", async () => {
    const secret = new TextEncoder().encode("super-secret-symmetric-key-32bytes");
    const token = await new SignJWT({ email: "alice@example.com" })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject("11111111-2222-4333-8444-555555555555")
      .setIssuer(TEST_ORIGIN)
      .setAudience(TEST_ORIGIN)
      .setExpirationTime("15m")
      .sign(secret);

    await assert.rejects(() =>
      verifyNeonAuthToken(token, {
        keySet: localJwks,
        issuer: TEST_ORIGIN,
        audience: TEST_ORIGIN,
      })
    );
  });

  it("rejects a JWT without a sub claim", async () => {
    const token = await signToken({ sub: "" });
    await assert.rejects(
      () =>
        verifyNeonAuthToken(token, {
          keySet: localJwks,
          issuer: TEST_ORIGIN,
          audience: TEST_ORIGIN,
        }),
      /sub/i
    );
  });
});

describe("resolveAuth middleware", () => {
  function buildTestApp() {
    const testApp = new Hono<{ Variables: AppVariables }>();
    testApp.use("*", resolveAuth);
    testApp.get("/whoami", (c) => c.json({ authId: c.get("authId") ?? null }));
    return testApp;
  }

  it("allows dev:<id> tokens outside production and rejects them in production", async () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevVercelEnv = process.env.VERCEL_ENV;
    const testApp = buildTestApp();
    try {
      process.env.NODE_ENV = "test";
      delete process.env.VERCEL_ENV;

      const devRes = await testApp.request("/whoami", {
        headers: { Authorization: "Bearer dev:alice-local" },
      });
      assert.deepEqual(await devRes.json(), { authId: "alice-local" });

      process.env.NODE_ENV = "production";
      const prodRes = await testApp.request("/whoami", {
        headers: { Authorization: "Bearer dev:alice-local" },
      });
      assert.deepEqual(await prodRes.json(), { authId: null });
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
      if (prevVercelEnv === undefined) delete process.env.VERCEL_ENV;
      else process.env.VERCEL_ENV = prevVercelEnv;
    }
  });

  it("fails closed when NEON_AUTH_BASE_URL is unset", async () => {
    const prevUrl = process.env.NEON_AUTH_BASE_URL;
    const testApp = buildTestApp();
    try {
      delete process.env.NEON_AUTH_BASE_URL;
      const res = await testApp.request("/whoami", {
        headers: { Authorization: "Bearer eyJhbGciOiJFZERTQSJ9.eyJzdWIiOiJ4In0.bad" },
      });
      assert.deepEqual(await res.json(), { authId: null });
    } finally {
      if (prevUrl === undefined) delete process.env.NEON_AUTH_BASE_URL;
      else process.env.NEON_AUTH_BASE_URL = prevUrl;
    }
  });
});

describe("GET /auth/native-return", () => {
  it("302 redirects strictly to fenced://sso-callback forwarding only the verifier", async () => {
    const res = await app.request(
      "/auth/native-return?neon_auth_session_verifier=ver_123&redirect=https://evil.example&next=javascript:alert(1)"
    );
    assert.equal(res.status, 302);
    assert.equal(
      res.headers.get("location"),
      "fenced://sso-callback?neon_auth_session_verifier=ver_123"
    );
  });

  it("forwards the OAuth error when verifier is absent", async () => {
    const res = await app.request("/auth/native-return?error=access_denied");
    assert.equal(res.status, 302);
    assert.equal(res.headers.get("location"), "fenced://sso-callback?error=access_denied");
  });
});
