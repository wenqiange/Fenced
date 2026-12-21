import "dotenv/config";
import crypto from "node:crypto";
import { z } from "zod";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { and, eq, sql } from "drizzle-orm";
import { appRouter } from "./trpc/routers";
import { createContext, type AppVariables } from "./trpc/context";
import { resolveAuth } from "./auth";
import { db } from "./db";
import { calendarConnections, calendarFeeds, consentEvents, feedback, users } from "./db/schema";
import { canAccess } from "@fenced/policy";
import {
  exchangeCode,
  fetchAccountEmail,
  googleOAuthConfig,
} from "./integrations/google-calendar";
import {
  exchangeOutlookCode,
  fetchOutlookAccountEmail,
  outlookOAuthConfig,
} from "./integrations/outlook-calendar";
import { verifyOAuthState } from "./integrations/oauth-state";
import { encryptToken } from "./integrations/token-crypto";
import { buildUserCalendar } from "./integrations/calendar-feed";
import {
  stopPushChannel,
  syncAllCalendars,
  syncConnection,
  verifyPushToken,
} from "./integrations/calendar-sync";
import {
  mapRevenueCatEventToPlan,
  mapStripeSubscriptionStatusToPlan,
  verifyRevenueCatAuth,
  verifyStripeSignature,
} from "./integrations/billing";

import { fetchSubscription } from "./integrations/stripe";
import { rateLimit } from "./rate-limit";
import { processStreakRollover } from "./jobs/streak-rollover";
import { processRetentionEnforcement } from "./jobs/retention-enforcement";

/**
 * Where the OAuth callback sends the browser when it is done.
 *
 * Expo's `openAuthSessionAsync` closes the in-app browser as soon as it sees
 * this URL, so it must match the `returnUrl` the app passes in.
 */
const APP_RETURN_URL =
  process.env.APP_OAUTH_RETURN_URL ?? "fenced://calendar-connected";

/**
 * Fixed app scheme target for Neon Auth native social OAuth bounce.
 * Never read from request parameters to prevent open redirects.
 */
const AUTH_NATIVE_RETURN_URL = "fenced://sso-callback";

const app = new Hono<{ Variables: AppVariables }>();

/**
 * Keeps secrets out of the log stream.
 *
 * The ICS feed path *is* the credential and the OAuth callback carries an
 * authorization code, so both are redacted before anything is written.
 */
function redactPath(path: string): string {
  if (path.startsWith("/calendar/feed/")) return "/calendar/feed/<redacted>";
  if (path.startsWith("/oauth/")) return `${path.split("?")[0]} <params redacted>`;
  if (path.startsWith("/auth/")) return `${path.split("?")[0]} <params redacted>`;
  return path;
}

// Request logger middleware
app.use("*", async (c, next) => {
  const start = Date.now();
  const method = c.req.method;
  const path = c.req.path;
  await next();
  const duration = Date.now() - start;
  const status = c.res.status;
  // Skip logging health checks to reduce noise
  if (path !== "/health") {
    console.log(`[http] ${method} ${redactPath(path)} ${status} - ${duration}ms`);
  }
});

app.use(
  "*",
  cors({
    origin: (origin) => {
      if (!origin) return "*";
      const allowed = process.env.ALLOWED_ORIGINS
        ? process.env.ALLOWED_ORIGINS.split(",").map((s) => s.trim())
        : [
            "http://localhost:3000",
            "http://localhost:8081",
            "http://localhost:5173",
            "http://localhost:19006",
            "https://fenced-web.onrender.com",
          ];
      if (allowed.includes(origin) || allowed.includes("*")) {
        return origin;
      }
      return null;
    },
    allowMethods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allowHeaders: ["Content-Type", "Authorization", "x-trpc-source", "x-vpc-signature", "x-signature"],
  })
);
app.use("/trpc/*", rateLimit({ name: "trpc", windowMs: 60 * 1000, max: 100 }));
// A feed token is guessable only by brute force, so cap the attempt rate.
// Calendar clients poll roughly hourly, so 30/min is generous for real use.
app.use("/calendar/feed/*", rateLimit({ name: "feed", windowMs: 60 * 1000, max: 30 }));
app.use("/auth/*", rateLimit({ name: "auth", windowMs: 60 * 1000, max: 30 }));
app.use("/oauth/*", rateLimit({ name: "oauth", windowMs: 60 * 1000, max: 20 }));
app.use("/webhooks/*", rateLimit({ name: "webhooks", windowMs: 60 * 1000, max: 60 }));
app.use("/api/feedback", rateLimit({ name: "feedback", windowMs: 60 * 1000, max: 10 }));

const FeedbackPayload = z.object({
  message: z.string().trim().min(3).max(2000),
  category: z.enum(["bug", "feature", "general"]).default("general"),
  locale: z.string().max(16).optional(),
});

app.post("/api/feedback", async (c) => {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON payload" }, 400);
  }
  const parsed = FeedbackPayload.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Malformed feedback", details: parsed.error.issues }, 400);
  }
  await db.insert(feedback).values(parsed.data);
  return c.json({ ok: true, receivedAt: new Date().toISOString() }, 201);
});

app.get("/health", async (c) => {
  let dbOk = false;
  try {
    await db.execute(sql`SELECT 1`);
    dbOk = true;
  } catch (err) {
    console.warn("[health] DB check failed:", err);
  }
  return c.json({
    status: dbOk ? "ok" : "degraded",
    database: dbOk ? "connected" : "disconnected",
    timestamp: new Date().toISOString(),
  });
});

function verifyCronAuth(authHeader: string | undefined): { ok: true } | { ok: false; status: 401 | 503; error: string } {
  // The scheduler keeps the token; this server only needs its SHA-256.
  const secret = process.env.CRON_SECRET;
  const digest = (text: string) => crypto.createHash("sha256").update(text).digest("hex");
  const expected = process.env.CRON_SECRET_SHA256 || (secret && digest(secret));
  if (!expected) {
    return { ok: false, status: 503, error: "CRON_SECRET is not configured on this server" };
  }
  if (!authHeader) {
    return { ok: false, status: 401, error: "Missing Authorization header" };
  }
  const expectedBuf = Buffer.from(expected);
  const actualBuf = Buffer.from(digest(authHeader.replace(/^Bearer /, "")));
  if (expectedBuf.length !== actualBuf.length || !crypto.timingSafeEqual(expectedBuf, actualBuf)) {
    return { ok: false, status: 401, error: "Unauthorized" };
  }
  return { ok: true };
}

// Cron Jobs Endpoint (Secured by Bearer CRON_SECRET with constant-time verify)
app.post("/api/cron/streak-rollover", async (c) => {
  const auth = verifyCronAuth(c.req.header("authorization"));
  if (!auth.ok) {
    return c.json({ error: auth.error }, auth.status);
  }
  const result = await processStreakRollover();
  return c.json({ success: true, ...result });
});

app.post("/api/cron/retention-enforcement", async (c) => {
  const auth = verifyCronAuth(c.req.header("authorization"));
  if (!auth.ok) {
    return c.json({ error: auth.error }, auth.status);
  }
  const result = await processRetentionEnforcement();
  return c.json({ success: true, ...result });
});

app.post("/api/cron/calendar-sync", async (c) => {
  const auth = verifyCronAuth(c.req.header("authorization"));
  if (!auth.ok) {
    return c.json({ error: auth.error }, auth.status);
  }
  const result = await syncAllCalendars();
  return c.json({ success: true, ...result });
});

export const VpcWebhookPayload = z.object({
  event: z.enum(["consent.granted", "consent.revoked"]),
  userId: z.string().uuid(),
  vendorRef: z.string().min(1).max(255),
  guardianEmail: z.string().email(),
  method: z.string().min(1).max(100).default("verified-parental-consent"),
  scope: z.string().min(1).max(100).default("full"),
  noticeVersion: z.string().min(1).max(50).default("2026-v1"),
  timestamp: z.string().datetime(),
});

app.post("/webhooks/vpc", async (c) => {
  const secret = process.env.VPC_WEBHOOK_SECRET;
  if (!secret) {
    return c.json({ error: "VPC_WEBHOOK_SECRET is not configured on this server" }, 503);
  }

  const signatureHeader = c.req.header("x-vpc-signature") ?? c.req.header("x-signature");
  if (!signatureHeader) {
    return c.json({ error: "Missing signature header" }, 401);
  }

  const rawBody = await c.req.text();
  const expectedSig = crypto
    .createHmac("sha256", secret)
    .update(rawBody, "utf8")
    .digest("hex");

  const providedSig = signatureHeader.replace(/^sha256=/, "");
  const expectedBuf = Buffer.from(expectedSig, "hex");
  const providedBuf = Buffer.from(providedSig, "hex");

  if (
    expectedBuf.length !== providedBuf.length ||
    !crypto.timingSafeEqual(expectedBuf, providedBuf)
  ) {
    return c.json({ error: "Invalid webhook signature" }, 401);
  }

  let body: unknown;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return c.json({ error: "Invalid JSON payload" }, 400);
  }

  const parsed = VpcWebhookPayload.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: "Malformed payload", details: parsed.error.issues }, 400);
  }

  const { event, userId, vendorRef, guardianEmail, method, scope, noticeVersion, timestamp } = parsed.data;

  // Replay protection: require timestamp to be within 5 minutes of server wall-clock
  const eventTime = new Date(timestamp).getTime();
  const now = Date.now();
  if (isNaN(eventTime) || Math.abs(now - eventTime) > 5 * 60 * 1000) {
    return c.json({ error: "Webhook timestamp expired or out of allowed window (5m)" }, 400);
  }

  // Deduplication: prevent replaying an already processed vendorRef
  const [existingEvent] = await db
    .select({ id: consentEvents.id })
    .from(consentEvents)
    .where(eq(consentEvents.vendorRef, vendorRef))
    .limit(1);

  if (existingEvent) {
    return c.json({ error: "Duplicate webhook event: vendorRef already processed" }, 409);
  }

  const [user] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  if (!user) {
    return c.json({ error: `User '${userId}' not found` }, 404);
  }

  const isGranted = event === "consent.granted";
  const eventDate = new Date(timestamp);

  await db.transaction(async (tx) => {
    await tx.insert(consentEvents).values({
      userId,
      guardianEmail,
      method,
      scope,
      noticeVersion,
      vendorRef,
      grantedAt: isGranted ? eventDate : null,
      revokedAt: isGranted ? null : eventDate,
    });

    await tx
      .update(users)
      .set({
        needsGuardianConsent: !isGranted,
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId));
  });

  return c.json({
    success: true,
    event,
    userId,
    needsGuardianConsent: !isGranted,
  });
});

/**
 * Receives Google Calendar push notifications (`events.watch`).
 *
 * Google authenticates the delivery by echoing the per-channel secret token in
 * `X-Goog-Channel-Token`, which we verify in constant time against the SHA-256
 * hash stored on `calendar_connections`. The sync itself holds a DB lease lock,
 * so bursty webhook deliveries coalesce safely.
 */
app.post("/webhooks/google-calendar", async (c) => {
  const channelId = c.req.header("x-goog-channel-id")?.trim();
  const channelToken = c.req.header("x-goog-channel-token")?.trim();
  const resourceId = c.req.header("x-goog-resource-id")?.trim();
  const resourceState = c.req.header("x-goog-resource-state")?.trim();

  if (!channelId || !channelToken) {
    return c.json({ error: "Missing Google channel headers" }, 401);
  }

  const [row] = await db
    .select({ connection: calendarConnections, ageBand: users.ageBand })
    .from(calendarConnections)
    .innerJoin(users, eq(calendarConnections.userId, users.id))
    .where(eq(calendarConnections.pushChannelId, channelId))
    .limit(1);

  if (
    !row ||
    !verifyPushToken(channelToken, row.connection.pushChannelTokenHash) ||
    (row.connection.pushResourceId &&
      resourceId &&
      row.connection.pushResourceId !== resourceId)
  ) {
    return c.json({ error: "Unauthorized push channel" }, 401);
  }

  if (
    !row.connection.syncEnabled ||
    !canAccess("external-calendar-sync", row.ageBand)
  ) {
    await stopPushChannel(row.connection);
    return c.json({ ok: true, ignored: true });
  }

  // Google sends an initial `sync` message immediately upon channel creation.
  if (resourceState === "sync") {
    return c.json({ ok: true, state: "sync" });
  }

  if (resourceState === "exists" || resourceState === "update") {
    const result = await syncConnection(row.connection);
    return c.json({
      ok: !result.error,
      pulled: result.pulled,
      pushed: result.pushed,
    });
  }

  return c.json({ ok: true, ignored: true });
});

/**
 * RevenueCat consumer subscription webhook (Phase 6).
 * Updates `users.planTier` using constant-time Bearer token verification.
 */
app.post("/webhooks/billing/revenuecat", async (c) => {
  const secret = process.env.REVENUECAT_WEBHOOK_SECRET;
  if (!secret) {
    return c.json({ error: "REVENUECAT_WEBHOOK_SECRET is not configured" }, 503);
  }
  if (!verifyRevenueCatAuth(c.req.header("authorization"), secret)) {
    return c.json({ error: "Unauthorized" }, 401);
  }

  let body: { event?: { type?: string; app_user_id?: string; entitlement_ids?: string[] } };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON payload" }, 400);
  }

  const event = body.event;
  if (!event?.type || !event.app_user_id) {
    return c.json({ error: "Malformed RevenueCat payload" }, 400);
  }

  const nextPlan = mapRevenueCatEventToPlan(event.type, event.entitlement_ids ?? []);
  if (!nextPlan) {
    return c.json({ ok: true, ignored: true });
  }

  // Anonymous RevenueCat ids are not UUIDs and belong to no account here.
  if (!z.string().uuid().safeParse(event.app_user_id).success) {
    return c.json({ ok: true, ignored: true });
  }
  await db
    .update(users)
    .set({ planTier: nextPlan, updatedAt: new Date() })
    .where(and(eq(users.id, event.app_user_id), eq(users.proLifetime, false)));

  return c.json({ ok: true, planTier: nextPlan });
});

/**
 * Stripe webhook: subscriptions and the one-time founder purchase.
 * Verifies `Stripe-Signature` HMAC-SHA256 with a 5-minute replay window.
 */
app.post("/webhooks/billing/stripe", async (c) => {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) {
    return c.json({ error: "STRIPE_WEBHOOK_SECRET is not configured" }, 503);
  }

  const rawBody = await c.req.text();
  if (!verifyStripeSignature(rawBody, c.req.header("stripe-signature"), secret)) {
    return c.json({ error: "Invalid Stripe signature" }, 401);
  }

  let payload: { type?: string; data?: { object?: Record<string, unknown> } };
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return c.json({ error: "Invalid JSON payload" }, 400);
  }

  const type = payload.type ?? "";
  const object = payload.data?.object ?? {};
  const uuid = z.string().uuid();

  if (type === "checkout.session.completed" || type === "checkout.session.async_payment_succeeded") {
    const userId = uuid.safeParse(object.client_reference_id);
    if (!userId.success) return c.json({ ok: true, ignored: true });
    const founderPaid = object.mode === "payment" && object.payment_status === "paid";
    await db
      .update(users)
      .set({
        ...(typeof object.customer === "string" ? { stripeCustomerId: object.customer } : {}),
        ...(founderPaid ? { planTier: "pro" as const, proLifetime: true } : {}),
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId.data));
    return c.json({ ok: true });
  }

  if (type.startsWith("customer.subscription.") && typeof object.id === "string") {
    const subscription = await fetchSubscription(object.id);
    const userId = uuid.safeParse(subscription.metadata?.userId);
    if (!userId.success) return c.json({ ok: true, ignored: true });
    const nextPlan = mapStripeSubscriptionStatusToPlan(subscription.status);
    await db
      .update(users)
      .set({ planTier: nextPlan, stripeCustomerId: subscription.customer, updatedAt: new Date() })
      .where(and(eq(users.id, userId.data), eq(users.proLifetime, false)));
    return c.json({ ok: true, planTier: nextPlan });
  }

  return c.json({ ok: true, ignored: true });
});

/**
 * Native OAuth bounce for Neon Auth social sign-in.
 *
 * Neon Auth requires an http(s) trusted domain for `callbackURL` and rejects
 * custom schemes like `fenced://`. After Google OAuth completes, Neon Auth
 * redirects here with `?neon_auth_session_verifier=...`; we 302 strictly to
 * the app's fixed `fenced://sso-callback` scheme forwarding only the verifier
 * (no open redirect), which closes `openAuthSessionAsync` in the mobile app.
 */
app.get("/auth/native-return", (c) => {
  const verifier = c.req.query("neon_auth_session_verifier")?.trim();
  if (!verifier) {
    const error = c.req.query("error")?.slice(0, 100);
    const query = error ? `?${new URLSearchParams({ error })}` : "";
    return c.redirect(`${AUTH_NATIVE_RETURN_URL}${query}`, 302);
  }
  const params = new URLSearchParams({ neon_auth_session_verifier: verifier });
  return c.redirect(`${AUTH_NATIVE_RETURN_URL}?${params.toString()}`, 302);
});

/**
 * Completes the Google OAuth flow.
 *
 * Public by necessity — Google calls it, not the app — so the signed `state`
 * is what proves which user started the flow. Every exit path redirects back
 * to the app's scheme, which is also what closes the in-app auth browser.
 */
app.get("/oauth/google/calendar/callback", async (c) => {
  const returnTo = (status: string, message?: string) => {
    const params = new URLSearchParams({ status });
    if (message) params.set("message", message);
    return c.redirect(`${APP_RETURN_URL}?${params.toString()}`, 302);
  };

  const error = c.req.query("error");
  if (error) {
    // The user pressed "cancel" on Google's consent screen.
    return returnTo("denied", error);
  }

  const code = c.req.query("code");
  const state = c.req.query("state");
  if (!code || !state) return returnTo("error", "Missing code or state");

  const verified = verifyOAuthState(state);
  if (!verified) return returnTo("error", "Authorization link expired");

  const config = googleOAuthConfig();
  if (!config) return returnTo("error", "Google Calendar is not configured");

  try {
    const tokens = await exchangeCode(config, code);
    if (!tokens.refreshToken) {
      // Without a refresh token the link would silently die within the hour,
      // so refuse it rather than store something that cannot be renewed.
      return returnTo(
        "error",
        "Google did not return a refresh token; remove Fenced from your Google account permissions and try again"
      );
    }

    const accountEmail = await fetchAccountEmail(tokens.accessToken);

    await db
      .insert(calendarConnections)
      .values({
        userId: verified.userId,
        provider: "google",
        accountEmail,
        externalCalendarId: "primary",
        accessTokenEnc: encryptToken(tokens.accessToken),
        refreshTokenEnc: encryptToken(tokens.refreshToken),
        accessTokenExpiresAt: tokens.expiresAt,
        scope: tokens.scope,
      })
      .onConflictDoUpdate({
        target: [
          calendarConnections.userId,
          calendarConnections.provider,
          calendarConnections.externalCalendarId,
        ],
        set: {
          accountEmail,
          accessTokenEnc: encryptToken(tokens.accessToken),
          refreshTokenEnc: encryptToken(tokens.refreshToken),
          accessTokenExpiresAt: tokens.expiresAt,
          scope: tokens.scope,
          // A re-grant means new permissions; the old cursor and error no
          // longer describe the connection.
          syncToken: null,
          syncEnabled: true,
          lastSyncError: null,
          updatedAt: new Date(),
        },
      });

    return returnTo("ok");
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    console.warn("[oauth] Google Calendar callback failed:", message);
    return returnTo("error", message);
  }
});

/**
 * Completes the Microsoft Outlook Calendar OAuth flow (Phase 5c).
 * Mirrors `/oauth/google/calendar/callback` with signed single-use state.
 */
app.get("/oauth/outlook/calendar/callback", async (c) => {
  const returnTo = (status: string, message?: string) => {
    const params = new URLSearchParams({ status });
    if (message) params.set("message", message);
    return c.redirect(`${APP_RETURN_URL}?${params.toString()}`, 302);
  };

  const error = c.req.query("error");
  if (error) return returnTo("denied", error);

  const code = c.req.query("code");
  const state = c.req.query("state");
  if (!code || !state) return returnTo("error", "Missing code or state");

  const verified = verifyOAuthState(state);
  if (!verified) return returnTo("error", "Authorization link expired");

  const config = outlookOAuthConfig();
  if (!config) return returnTo("error", "Outlook Calendar is not configured");

  try {
    const tokens = await exchangeOutlookCode(config, code);
    if (!tokens.refreshToken) {
      return returnTo(
        "error",
        "Microsoft did not return a refresh token; reconnect with offline_access consent"
      );
    }

    const accountEmail = await fetchOutlookAccountEmail(tokens.accessToken);

    await db
      .insert(calendarConnections)
      .values({
        userId: verified.userId,
        provider: "outlook",
        accountEmail,
        externalCalendarId: "primary",
        accessTokenEnc: encryptToken(tokens.accessToken),
        refreshTokenEnc: encryptToken(tokens.refreshToken),
        accessTokenExpiresAt: tokens.expiresAt,
        scope: tokens.scope,
      })
      .onConflictDoUpdate({
        target: [
          calendarConnections.userId,
          calendarConnections.provider,
          calendarConnections.externalCalendarId,
        ],
        set: {
          accountEmail,
          accessTokenEnc: encryptToken(tokens.accessToken),
          refreshTokenEnc: encryptToken(tokens.refreshToken),
          accessTokenExpiresAt: tokens.expiresAt,
          scope: tokens.scope,
          syncToken: null,
          syncEnabled: true,
          lastSyncError: null,
          updatedAt: new Date(),
        },
      });

    return returnTo("ok");
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    console.warn("[oauth] Outlook Calendar callback failed:", message);
    return returnTo("error", message);
  }
});

/**
 * Serves a user's subscribable ICS feed.
 *
 * Unauthenticated by design: Google, Outlook and Apple fetch this URL with no
 * ability to carry a bearer token, so the path token is the credential. It is
 * high-entropy, rate limited, redacted from logs, revocable by rotation, and
 * queried strictly via SHA-256 tokenHash (never stored or queried as plaintext).
 */
app.get("/calendar/feed/:filename", async (c) => {
  const filename = c.req.param("filename");
  if (!filename.endsWith(".ics")) return c.text("Not found", 404);
  const token = filename.slice(0, -".ics".length);
  if (!token) return c.text("Not found", 404);
  const tokenHash = crypto.createHash("sha256").update(token).digest("hex");

  let feed: typeof calendarFeeds.$inferSelect | undefined;
  let body: string;
  try {
    const [row] = await db
      .select({ feed: calendarFeeds, ageBand: users.ageBand })
      .from(calendarFeeds)
      .innerJoin(users, eq(calendarFeeds.userId, users.id))
      .where(eq(calendarFeeds.tokenHash, tokenHash))
      .limit(1);

    // Same response for an unknown token, a rotated-away one, and one whose
    // owner may no longer publish — probing must not distinguish them.
    //
    // The band is re-checked on every fetch because a feed created as an adult
    // outlives an age correction, and a public URL exposing a minor's week is
    // exactly what the age gate exists to prevent.
    if (!row || !canAccess("calendar-feed-publish", row.ageBand)) {
      return c.text("Not found", 404);
    }
    feed = row.feed;

    body = await buildUserCalendar(feed.userId, {
      includeEvents: feed.includeEvents,
      includeFencedHours: feed.includeFencedHours,
      includeTaskDueDates: feed.includeTaskDueDates,
    });
  } catch (err) {
    // This endpoint is public, so the response must not carry query text or
    // stack frames. 503 also tells calendar clients to retry rather than
    // treating the subscription as gone.
    console.error("[calendar-feed] Failed to build feed:", err);
    return c.text("Calendar feed temporarily unavailable", 503);
  }

  try {
    await db
      .update(calendarFeeds)
      .set({
        lastAccessedAt: new Date(),
        accessCount: sql`${calendarFeeds.accessCount} + 1`,
      })
      .where(eq(calendarFeeds.id, feed.id));
  } catch (err) {
    // Access bookkeeping is diagnostics only — never fail the fetch over it.
    console.warn("[calendar-feed] Could not record feed access:", err);
  }

  return new Response(body, {
    status: 200,
    headers: {
      "content-type": "text/calendar; charset=utf-8",
      "content-disposition": 'inline; filename="fenced.ics"',
      // `private` keeps a shared proxy from caching one user's calendar.
      "cache-control": "private, max-age=300",
    },
  });
});

app.use("*", resolveAuth);

app.use("/trpc/*", async (c) => {
  const response = await fetchRequestHandler({
    endpoint: "/trpc",
    req: c.req.raw,
    router: appRouter,
    createContext: () => createContext(c),
  });
  return response;
});

export { app };
export type { AppRouter } from "./trpc/routers";
