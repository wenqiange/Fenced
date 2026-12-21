import { test } from "node:test";
import assert from "node:assert/strict";
import { app } from "../app";
import {
  hashPushToken,
  pushWebhookUrl,
  verifyPushToken,
} from "../integrations/calendar-sync";

test("pushWebhookUrl returns HTTPS webhook URL only for public HTTPS origins", () => {
  const orig = process.env.API_PUBLIC_URL;
  try {
    delete process.env.API_PUBLIC_URL;
    assert.equal(pushWebhookUrl(), null);

    process.env.API_PUBLIC_URL = "http://localhost:3001";
    assert.equal(pushWebhookUrl(), null);

    process.env.API_PUBLIC_URL = "https://localhost:3001";
    assert.equal(pushWebhookUrl(), null);

    process.env.API_PUBLIC_URL = "http://api.fenced.app";
    assert.equal(pushWebhookUrl(), null);

    process.env.API_PUBLIC_URL = "https://api.fenced.app/";
    assert.equal(pushWebhookUrl(), "https://api.fenced.app/webhooks/google-calendar");

    process.env.API_PUBLIC_URL = "https://api.fenced.app";
    assert.equal(pushWebhookUrl(), "https://api.fenced.app/webhooks/google-calendar");
  } finally {
    if (orig === undefined) delete process.env.API_PUBLIC_URL;
    else process.env.API_PUBLIC_URL = orig;
  }
});

test("verifyPushToken uses constant-time SHA-256 hash verification", () => {
  const token = "super-secret-channel-token-0123456789abcdef";
  const hash = hashPushToken(token);

  assert.equal(verifyPushToken(token, hash), true);
  assert.equal(verifyPushToken("wrong-token", hash), false);
  assert.equal(verifyPushToken("", hash), false);
  assert.equal(verifyPushToken(undefined, hash), false);
  assert.equal(verifyPushToken(token, null), false);
  assert.equal(verifyPushToken(token, "not-valid-hex"), false);
});

test("Google Calendar push webhook rejects requests missing channel headers", async () => {
  const resMissingBoth = await app.request("/webhooks/google-calendar", {
    method: "POST",
  });
  assert.equal(resMissingBoth.status, 401);

  const resMissingToken = await app.request("/webhooks/google-calendar", {
    method: "POST",
    headers: {
      "x-goog-channel-id": "chan-123",
      "x-goog-resource-state": "exists",
    },
  });
  assert.equal(resMissingToken.status, 401);

  const resMissingId = await app.request("/webhooks/google-calendar", {
    method: "POST",
    headers: {
      "x-goog-channel-token": "tok-123",
      "x-goog-resource-state": "exists",
    },
  });
  assert.equal(resMissingId.status, 401);
});
