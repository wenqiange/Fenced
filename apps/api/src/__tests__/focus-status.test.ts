import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildSlackProfilePayload,
  canPublishFocusStatus,
  isValidDiscordWebhookUrl,
  publishDiscordFocusStatus,
  publishSlackFocusStatus,
} from "../integrations/focus-status";

test("canPublishFocusStatus allows only adult accounts", () => {
  assert.equal(canPublishFocusStatus("adult"), true);
  assert.equal(canPublishFocusStatus("teen"), false);
  assert.equal(canPublishFocusStatus("child"), false);
  assert.equal(canPublishFocusStatus(null), false);
});

test("buildSlackProfilePayload sets status + expiration when active and clears when inactive", () => {
  const end = new Date("2026-12-21T22:00:00Z");
  const active = buildSlackProfilePayload({ active: true, endsAt: end });
  assert.equal(active.profile.status_emoji, ":evergreen_tree:");
  assert.equal(active.profile.status_expiration, Math.floor(end.getTime() / 1000));

  const cleared = buildSlackProfilePayload({ active: false });
  assert.equal(cleared.profile.status_text, "");
  assert.equal(cleared.profile.status_expiration, 0);
});

test("isValidDiscordWebhookUrl prevents SSRF by restricting host and path", () => {
  assert.equal(
    isValidDiscordWebhookUrl("https://discord.com/api/webhooks/123456789/abc_DEF-123"),
    true,
  );
  assert.equal(
    isValidDiscordWebhookUrl("http://discord.com/api/webhooks/123456789/abc"),
    false,
  );
  assert.equal(
    isValidDiscordWebhookUrl("https://169.254.169.254/latest/meta-data"),
    false,
  );
  assert.equal(
    isValidDiscordWebhookUrl("https://evil.example/api/webhooks/123/abc"),
    false,
  );
});

test("publishSlackFocusStatus and publishDiscordFocusStatus fail closed for minors", async () => {
  const slack = await publishSlackFocusStatus("xoxp-test", "teen", { active: true });
  assert.equal(slack.ok, false);

  const discord = await publishDiscordFocusStatus(
    "https://discord.com/api/webhooks/123/abc",
    "child",
    { active: true },
  );
  assert.equal(discord.ok, false);
});
