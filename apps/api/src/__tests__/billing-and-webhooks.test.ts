import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import {
  mapRevenueCatEventToPlan,
  mapStripeSubscriptionStatusToPlan,
  verifyRevenueCatAuth,
  verifyStripeSignature,
} from "../integrations/billing";
import { buildCheckoutParams, canPurchase } from "../integrations/stripe";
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

test("Checkout params: one trial per account, founder is a one-time payment", () => {
  const base = { userId: "u1", email: "a@example.com", customerId: null };

  const first = buildCheckoutParams({ ...base, plan: "annual" });
  assert.equal(first.get("mode"), "subscription");
  assert.equal(first.get("line_items[0][price_data][unit_amount]"), "2499");
  assert.equal(first.get("subscription_data[trial_period_days]"), "7");
  assert.equal(first.get("payment_method_collection"), "if_required");
  assert.equal(first.get("subscription_data[metadata][userId]"), "u1");

  const returning = buildCheckoutParams({ ...base, plan: "monthly", customerId: "cus_1" });
  assert.equal(returning.get("subscription_data[trial_period_days]"), null);
  assert.equal(returning.get("customer"), "cus_1");
  assert.equal(returning.get("customer_email"), null);

  const founder = buildCheckoutParams({ ...base, plan: "founder" });
  assert.equal(founder.get("mode"), "payment");
  assert.equal(founder.get("subscription_data[metadata][userId]"), null);
});

test("Nothing is purchasable without both Stripe keys, or for minors", () => {
  const { STRIPE_SECRET_KEY: k, STRIPE_WEBHOOK_SECRET: w } = process.env;
  try {
    delete process.env.STRIPE_WEBHOOK_SECRET;
    process.env.STRIPE_SECRET_KEY = "sk_test_x";
    assert.equal(canPurchase("adult"), false);
    process.env.STRIPE_WEBHOOK_SECRET = "whsec_x";
    assert.equal(canPurchase("adult"), true);
    assert.equal(canPurchase("teen"), false);
    assert.equal(canPurchase(undefined), false);
  } finally {
    if (k === undefined) delete process.env.STRIPE_SECRET_KEY; else process.env.STRIPE_SECRET_KEY = k;
    if (w === undefined) delete process.env.STRIPE_WEBHOOK_SECRET; else process.env.STRIPE_WEBHOOK_SECRET = w;
  }
});
