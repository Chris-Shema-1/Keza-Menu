import crypto from "node:crypto";

const DEFAULT_BASE_URL = "https://test.dodopayments.com";

function env(name: string): string | undefined {
  const v = process.env[name];
  return v && v.length > 0 ? v : undefined;
}

export function dodoConfigured(): boolean {
  return Boolean(env("DODO_API_KEY") && env("DODO_PRODUCT_ID"));
}

function baseUrl(): string {
  return env("DODO_BASE_URL") ?? DEFAULT_BASE_URL;
}

function apiKey(): string {
  const k = env("DODO_API_KEY");
  if (!k) throw new Error("DODO_API_KEY is not configured");
  return k;
}

export function productId(): string {
  const id = env("DODO_PRODUCT_ID");
  if (!id) throw new Error("DODO_PRODUCT_ID is not configured");
  return id;
}

async function call<T>(path: string, init: RequestInit): Promise<T> {
  const res = await fetch(`${baseUrl()}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${apiKey()}`,
      "Content-Type": "application/json",
      Accept: "application/json",
      ...(init.headers ?? {}),
    },
  });
  const text = await res.text();
  let body: unknown;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  if (!res.ok) {
    throw new Error(
      `Dodo API ${res.status} on ${path}: ${typeof body === "string" ? body : JSON.stringify(body)}`
    );
  }
  return body as T;
}

export interface DodoCheckoutInput {
  restaurantId: string;
  restaurantSlug: string;
  managerEmail: string;
  managerName: string;
  successUrl: string;
  cancelUrl: string;
}

export interface DodoCheckoutResult {
  url: string;
  subscriptionId?: string;
  paymentLinkId?: string;
}

/**
 * Create a Dodo subscription checkout. Returns the hosted payment URL to redirect the manager to.
 *
 * Shape modelled on the Dodo Payments REST API for subscriptions. If the response differs
 * (e.g. `payment_link` vs `checkout_url`), adjust the field read near the bottom — every other
 * piece of the integration keeps working.
 */
export async function createSubscriptionCheckout(
  input: DodoCheckoutInput
): Promise<DodoCheckoutResult> {
  const payload = {
    product_id: productId(),
    quantity: 1,
    payment_link: true,
    return_url: input.successUrl,
    customer: {
      email: input.managerEmail,
      name: input.managerName,
    },
    metadata: {
      restaurantId: input.restaurantId,
      restaurantSlug: input.restaurantSlug,
    },
    billing: {
      country: "RW",
    },
  };

  const res = await call<{
    subscription_id?: string;
    payment_link?: string;
    checkout_url?: string;
    url?: string;
    id?: string;
  }>("/subscriptions", {
    method: "POST",
    body: JSON.stringify(payload),
  });

  const url = res.payment_link ?? res.checkout_url ?? res.url;
  if (!url) {
    throw new Error(
      `Dodo checkout did not return a hosted URL. Got: ${JSON.stringify(res)}`
    );
  }
  return {
    url,
    subscriptionId: res.subscription_id ?? res.id,
  };
}

/**
 * Verify a Dodo webhook signature using HMAC-SHA256 over the raw request body.
 * The webhook secret and header name are read from env so they can be swapped without
 * changing code.
 */
export function verifyWebhook(rawBody: Buffer, signature: string | undefined): boolean {
  const secret = env("DODO_WEBHOOK_SECRET");
  if (!secret) return false;
  if (!signature) return false;
  const expected = crypto
    .createHmac("sha256", secret)
    .update(rawBody)
    .digest("hex");
  // Signatures may arrive as "sha256=<hex>" or just "<hex>"
  const received = signature.startsWith("sha256=") ? signature.slice(7) : signature;
  if (received.length !== expected.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(received, "hex"), Buffer.from(expected, "hex"));
  } catch {
    return false;
  }
}

export function webhookHeaderName(): string {
  return env("DODO_WEBHOOK_HEADER") ?? "webhook-signature";
}

export function webhookEventIdHeader(): string {
  return env("DODO_WEBHOOK_ID_HEADER") ?? "webhook-id";
}
