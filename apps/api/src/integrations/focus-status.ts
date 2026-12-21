/**
 * Third-party focus status publishers for Slack and Discord (Phase 5c, Wave 5c).
 *
 * Compliance rule (docs/07-roadmap.md): strictly `adult`-only, because it
 * publishes a user's live focus activity to a third-party service.
 */

export function canPublishFocusStatus(ageBand: string | null | undefined): boolean {
  return ageBand === "adult";
}

export interface SlackFocusStatusInput {
  active: boolean;
  endsAt?: Date | null;
  statusText?: string;
  statusEmoji?: string;
}

export function buildSlackProfilePayload(input: SlackFocusStatusInput) {
  if (!input.active) {
    return {
      profile: {
        status_text: "",
        status_emoji: "",
        status_expiration: 0,
      },
    };
  }
  const expiration = input.endsAt ? Math.floor(input.endsAt.getTime() / 1000) : 0;
  return {
    profile: {
      status_text: (input.statusText ?? "In a Fenced focus session").slice(0, 100),
      status_emoji: input.statusEmoji ?? ":evergreen_tree:",
      status_expiration: expiration,
    },
  };
}

export async function publishSlackFocusStatus(
  accessToken: string,
  ageBand: string,
  input: SlackFocusStatusInput,
): Promise<{ ok: boolean; error?: string }> {
  if (!canPublishFocusStatus(ageBand)) {
    return { ok: false, error: "Focus status integrations are adult-only" };
  }

  const profileRes = await fetch("https://slack.com/api/users.profile.set", {
    method: "POST",
    headers: {
      authorization: `Bearer ${accessToken}`,
      "content-type": "application/json; charset=utf-8",
    },
    body: JSON.stringify(buildSlackProfilePayload(input)),
  });
  const profileJson = (await profileRes.json()) as { ok: boolean; error?: string };
  if (!profileJson.ok) return profileJson;

  if (input.active && input.endsAt) {
    const mins = Math.max(1, Math.ceil((input.endsAt.getTime() - Date.now()) / 60_000));
    await fetch(
      `https://slack.com/api/dnd.setSnooze?num_minutes=${encodeURIComponent(String(mins))}`,
      {
        method: "POST",
        headers: { authorization: `Bearer ${accessToken}` },
      },
    );
  } else if (!input.active) {
    await fetch("https://slack.com/api/dnd.endSnooze", {
      method: "POST",
      headers: { authorization: `Bearer ${accessToken}` },
    });
  }

  return { ok: true };
}

/** Validates that a Discord webhook URL points strictly to Discord's official HTTPS webhook host (prevents SSRF). */
export function isValidDiscordWebhookUrl(raw: string): boolean {
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:") return false;
    const host = url.hostname.toLowerCase();
    if (host !== "discord.com" && host !== "discordapp.com") return false;
    return /^\/api\/webhooks\/\d+\/[A-Za-z0-9_-]+$/.test(url.pathname);
  } catch {
    return false;
  }
}

export async function publishDiscordFocusStatus(
  webhookUrl: string,
  ageBand: string,
  input: { active: boolean; endsAt?: Date | null; label?: string },
): Promise<{ ok: boolean; error?: string }> {
  if (!canPublishFocusStatus(ageBand)) {
    return { ok: false, error: "Focus status integrations are adult-only" };
  }
  if (!isValidDiscordWebhookUrl(webhookUrl)) {
    return { ok: false, error: "Invalid Discord webhook URL" };
  }

  const content = input.active
    ? `🌲 Focusing${input.label ? ` on ${input.label}` : ""}${input.endsAt ? ` until ${input.endsAt.toISOString().slice(11, 16)} UTC` : ""}.`
    : "✅ Focus session finished.";

  const res = await fetch(webhookUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ content }),
  });
  return { ok: res.ok, ...(res.ok ? {} : { error: `HTTP ${res.status}` }) };
}
