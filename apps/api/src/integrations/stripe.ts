import type { AgeBand } from "@fenced/core";

/** Prices live here, next to the checkout that charges them (EUR cents). */
export const STRIPE_PLANS = {
  annual: { amount: 2499, interval: "year", name: "Fenced Pro (annual)" },
  monthly: { amount: 399, interval: "month", name: "Fenced Pro (monthly)" },
  founder: { amount: 2900, interval: null, name: "Fenced Founder (lifetime)" },
} as const;
export type StripePlan = keyof typeof STRIPE_PLANS;

export const FOUNDER_LIMIT = 500;
export const TRIAL_DAYS = 7;

/** Both keys, or nothing: charging without the webhook would never grant Pro. */
export function isStripeConfigured(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_WEBHOOK_SECRET);
}

/** Only adults can enter the purchase contract, so only adults ever see a paywall. */
export function canPurchase(ageBand: string | undefined): boolean {
  return isStripeConfigured() && (ageBand as AgeBand | undefined) === "adult";
}

export function webAppUrl(): string {
  return (process.env.WEB_APP_URL ?? "https://fenced-web.onrender.com").replace(/\/+$/, "");
}

async function stripe<T>(method: "GET" | "POST" | "DELETE", path: string, body?: URLSearchParams): Promise<T> {
  const res = await fetch(`https://api.stripe.com/v1${path}`, {
    method,
    headers: { Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}` },
    body,
    signal: AbortSignal.timeout(15_000),
  });
  const json = (await res.json()) as T & { error?: { message?: string } };
  // Already gone is what a DELETE wants, and lets a half-finished one be retried.
  if (method === "DELETE" && res.status === 404) return json;
  if (!res.ok) throw new Error(`Stripe ${method} ${path.split("/")[1]} failed (${res.status}): ${json.error?.message ?? "unknown"}`);
  return json;
}

export function buildCheckoutParams(options: {
  plan: StripePlan;
  userId: string;
  email: string | null;
  customerId: string | null;
}): URLSearchParams {
  const { plan, userId, email, customerId } = options;
  const price = STRIPE_PLANS[plan];
  const params = new URLSearchParams({
    mode: price.interval ? "subscription" : "payment",
    success_url: `${webAppUrl()}/profile/pro?checkout=success`,
    cancel_url: `${webAppUrl()}/profile/pro`,
    client_reference_id: userId,
    "metadata[userId]": userId,
    "metadata[plan]": plan,
    "line_items[0][quantity]": "1",
    "line_items[0][price_data][currency]": "eur",
    "line_items[0][price_data][unit_amount]": String(price.amount),
    "line_items[0][price_data][product_data][name]": price.name,
  });
  if (customerId) params.set("customer", customerId);
  else if (email) params.set("customer_email", email);

  if (price.interval) {
    params.set("line_items[0][price_data][recurring][interval]", price.interval);
    params.set("subscription_data[metadata][userId]", userId);
    // One trial per account: a known customer has already had theirs.
    if (!customerId) {
      params.set("subscription_data[trial_period_days]", String(TRIAL_DAYS));
      params.set("subscription_data[trial_settings][end_behavior][missing_payment_method]", "cancel");
      params.set("payment_method_collection", "if_required");
    }
  } else if (!customerId) {
    params.set("customer_creation", "always");
  }
  return params;
}

export async function createCheckout(options: Parameters<typeof buildCheckoutParams>[0]): Promise<string> {
  const session = await stripe<{ url: string }>("POST", "/checkout/sessions", buildCheckoutParams(options));
  return session.url;
}

export async function createPortal(customerId: string): Promise<string> {
  const session = await stripe<{ url: string }>(
    "POST",
    "/billing_portal/sessions",
    new URLSearchParams({ customer: customerId, return_url: `${webAppUrl()}/profile/pro` }),
  );
  return session.url;
}

/** Deleting the customer also cancels any live subscription immediately. */
export async function deleteCustomer(customerId: string): Promise<void> {
  await stripe("DELETE", `/customers/${encodeURIComponent(customerId)}`);
}

export interface StripeSubscription {
  status: string;
  customer: string;
  metadata?: { userId?: string };
}

/** Webhooks arrive out of order, so the live subscription is the truth, not the event body. */
export function fetchSubscription(id: string): Promise<StripeSubscription> {
  return stripe<StripeSubscription>("GET", `/subscriptions/${encodeURIComponent(id)}`);
}
