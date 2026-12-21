import crypto from "node:crypto";
import type { PlanTier } from "@fenced/policy";

/**
 * Constant-time verification for RevenueCat webhook Authorization header
 * (`Bearer <REVENUECAT_WEBHOOK_SECRET>` or raw token).
 */
export function verifyRevenueCatAuth(
  authHeader: string | undefined,
  secret: string | undefined,
): boolean {
  if (!authHeader || !secret) return false;
  const provided = authHeader.startsWith("Bearer ")
    ? authHeader.slice("Bearer ".length).trim()
    : authHeader.trim();
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(secret, "utf8");
  if (a.length !== b.length || a.length === 0) return false;
  return crypto.timingSafeEqual(a, b);
}

/** Maps RevenueCat webhook event type to Fenced plan tier (or null if no tier change). */
export function mapRevenueCatEventToPlan(
  eventType: string,
  entitlementIds: readonly string[] = [],
): PlanTier | null {
  const activeEvents = new Set([
    "INITIAL_PURCHASE",
    "RENEWAL",
    "UNCANCELLATION",
    "PRODUCT_CHANGE",
  ]);
  const revokeEvents = new Set(["EXPIRATION"]);

  if (activeEvents.has(eventType)) {
    return entitlementIds.includes("team") ? "team" : "pro";
  }
  if (revokeEvents.has(eventType)) {
    return "free";
  }
  return null;
}

/**
 * Verifies a Stripe `Stripe-Signature` header (`t=<unix>,v1=<hex>`) with a
 * 5-minute replay tolerance using constant-time HMAC-SHA256 comparison.
 */
export function verifyStripeSignature(
  rawBody: string,
  sigHeader: string | undefined,
  secret: string | undefined,
  nowSec = Math.floor(Date.now() / 1000),
  toleranceSec = 300,
): boolean {
  if (!sigHeader || !secret) return false;
  let timestamp: number | null = null;
  const signatures: string[] = [];

  for (const part of sigHeader.split(",")) {
    const [k, v] = part.trim().split("=");
    if (k === "t") timestamp = Number(v);
    if (k === "v1" && v) signatures.push(v);
  }

  if (
    timestamp === null ||
    !Number.isFinite(timestamp) ||
    Math.abs(nowSec - timestamp) > toleranceSec ||
    signatures.length === 0
  ) {
    return false;
  }

  const expectedHex = crypto
    .createHmac("sha256", secret)
    .update(`${timestamp}.${rawBody}`, "utf8")
    .digest("hex");
  const expectedBuf = Buffer.from(expectedHex, "hex");

  return signatures.some((sig) => {
    const providedBuf = Buffer.from(sig, "hex");
    return (
      providedBuf.length === expectedBuf.length &&
      expectedBuf.length > 0 &&
      crypto.timingSafeEqual(expectedBuf, providedBuf)
    );
  });
}

export function mapStripeSubscriptionStatusToPlan(
  status: string,
  tierMetadata?: string,
): PlanTier {
  // past_due: Stripe is still retrying the card, so access continues meanwhile.
  if (status === "active" || status === "trialing" || status === "past_due") {
    return tierMetadata === "team" ? "team" : "pro";
  }
  return "free";
}
