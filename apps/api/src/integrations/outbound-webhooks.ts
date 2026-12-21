import crypto from "node:crypto";
import { canAccessWithPlan, type PlanTier } from "@fenced/policy";

export type OutboundWebhookEvent = "session.completed" | "task.completed";

const PRIVATE_IP_RE =
  /^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|0\.0\.0\.0|\[::1\]|localhost$)/i;

/**
 * Validates that an outbound webhook destination (Zapier/IFTTT/custom) is
 * public HTTPS and not a loopback/RFC1918/metadata SSRF target.
 */
export function isSafeWebhookUrl(raw: string): boolean {
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:") return false;
    if (PRIVATE_IP_RE.test(url.hostname)) return false;
    if (url.hostname.endsWith(".local") || url.hostname.endsWith(".internal")) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function signWebhookPayload(rawBody: string, secret: string): string {
  return `sha256=${crypto.createHmac("sha256", secret).update(rawBody, "utf8").digest("hex")}`;
}

export async function dispatchOutboundWebhook(options: {
  url: string;
  secret: string;
  ageBand: string;
  plan: PlanTier;
  event: OutboundWebhookEvent;
  payload: Record<string, unknown>;
}): Promise<{ ok: boolean; error?: string }> {
  if (!canAccessWithPlan("outbound-webhooks", options.ageBand, options.plan)) {
    return { ok: false, error: "Outbound webhooks require an adult Pro or Team plan" };
  }
  if (!isSafeWebhookUrl(options.url)) {
    return { ok: false, error: "Webhook URL must be a public HTTPS endpoint" };
  }

  const body = JSON.stringify({
    event: options.event,
    sentAt: new Date().toISOString(),
    data: options.payload,
  });
  const sig = signWebhookPayload(body, options.secret);

  const res = await fetch(options.url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-fenced-event": options.event,
      "x-fenced-signature": sig,
    },
    body,
  });
  return { ok: res.ok, ...(res.ok ? {} : { error: `HTTP ${res.status}` }) };
}
