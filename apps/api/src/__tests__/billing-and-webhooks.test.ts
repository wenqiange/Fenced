import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import {
  mapRevenueCatEventToPlan,
  mapStripeSubscriptionStatusToPlan,
  verifyRevenueCatAuth,
  verifyStripeSignature,
} from "../integrations/billing";
import {
  dispatchOutboundWebhook,
  isSafeWebhookUrl,
  signWebhookPayload,
} from "../integrations/outbound-webhooks";

test("RevenueCat auth verification and event-to-plan mapping", () => {
  assert.equal(verifyRevenueCatAuth("Bearer secret-123", "secret-123"), true);
  assert.equal(verifyRevenueCatAuth("secret-123", "secret-123"), true);
  assert.equal(verifyRevenueCatAuth("Bearer wrong", "secret-123"), false);
  assert.equal(verifyRevenueCatAuth(undefined, "secret-123"), false);

  assert.equal(mapRevenueCatEventToPlan("INITIAL_PURCHASE", ["pro"]), "pro");
  assert.equal(mapRevenueCatEventToPlan("RENEWAL", ["team"]), "team");
  assert.equal(mapRevenueCatEventToPlan("EXPIRATION", ["pro"]), "free");
  assert.equal(mapRevenueCatEventToPlan("TEST", []), null);
});

test("Stripe signature verification enforces HMAC and 5-minute replay window", () => {
  const secret = "whsec_test_secret";
  const body = JSON.stringify({ type: "customer.subscription.updated" });
  const nowSec = 1_700_000_000;
  const sig = crypto
    .createHmac("sha256", secret)
    .update(`${nowSec}.${body}`, "utf8")
    .digest("hex");

  assert.equal(verifyStripeSignature(body, `t=${nowSec},v1=${sig}`, secret, nowSec), true);
  assert.equal(verifyStripeSignature(body, `t=${nowSec},v1=deadbeef`, secret, nowSec), false);
  // Stale timestamp (> 300s) rejected
  assert.equal(verifyStripeSignature(body, `t=${nowSec},v1=${sig}`, secret, nowSec + 600), false);

  assert.equal(mapStripeSubscriptionStatusToPlan("active", "team"), "team");
  assert.equal(mapStripeSubscriptionStatusToPlan("trialing"), "pro");
  assert.equal(mapStripeSubscriptionStatusToPlan("canceled", "team"), "free");
});

test("Outbound webhooks block SSRF targets and enforce adult Pro/Team gating", async () => {
  assert.equal(isSafeWebhookUrl("https://hooks.zapier.com/hooks/catch/123/abc"), true);
  assert.equal(isSafeWebhookUrl("http://hooks.zapier.com/hooks/catch/123/abc"), false);
  assert.equal(isSafeWebhookUrl("https://127.0.0.1/hook"), false);
  assert.equal(isSafeWebhookUrl("https://169.254.169.254/latest/meta-data"), false);
  assert.equal(isSafeWebhookUrl("https://10.0.0.1/internal"), false);

  const sig = signWebhookPayload('{"ok":true}', "my-secret");
  assert.ok(sig.startsWith("sha256="));

  const minorDenied = await dispatchOutboundWebhook({
    url: "https://hooks.zapier.com/hooks/catch/123/abc",
    secret: "s",
    ageBand: "teen",
    plan: "pro",
    event: "session.completed",
    payload: {},
  });
  assert.equal(minorDenied.ok, false);

  const freeDenied = await dispatchOutboundWebhook({
    url: "https://hooks.zapier.com/hooks/catch/123/abc",
    secret: "s",
    ageBand: "adult",
    plan: "free",
    event: "session.completed",
    payload: {},
  });
  assert.equal(freeDenied.ok, false);
});
