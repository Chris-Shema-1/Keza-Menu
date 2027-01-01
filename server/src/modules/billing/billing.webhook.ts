import type { Request, Response } from "express";
import { prisma } from "../../config/prisma.js";
import { verifyWebhook, webhookHeaderName, webhookEventIdHeader } from "./dodo.client.js";
import type { Prisma } from "../../generated/prisma/client.js";

/**
 * Dodo Payments webhook receiver.
 *
 * Mounted at POST /api/billing/webhook with an express.raw() body parser so we can verify
 * the HMAC signature over the exact bytes Dodo signed. The handler is idempotent on
 * providerEventId and never trusts the payload before verifying the signature.
 */
export async function handleDodoWebhook(req: Request, res: Response) {
  const raw: Buffer = (req as Request & { body: Buffer }).body;
  if (!Buffer.isBuffer(raw)) {
    return res.status(400).json({ message: "Missing raw body." });
  }

  const sigHeader = req.header(webhookHeaderName());
  if (!verifyWebhook(raw, sigHeader)) {
    return res.status(401).json({ message: "Signature check failed." });
  }

  let event:
    | {
        type?: string;
        data?: Record<string, unknown>;
      }
    | null = null;
  try {
    event = JSON.parse(raw.toString("utf8"));
  } catch {
    return res.status(400).json({ message: "Invalid JSON." });
  }
  if (!event || typeof event.type !== "string") {
    return res.status(400).json({ message: "Malformed event." });
  }

  const providerEventId =
    req.header(webhookEventIdHeader()) ??
    (typeof event.data?.event_id === "string" ? (event.data.event_id as string) : null) ??
    (typeof (event as { id?: unknown }).id === "string" ? String((event as { id?: unknown }).id) : null);

  if (!providerEventId) {
    return res.status(400).json({ message: "Missing event id." });
  }

  // Idempotency: if we've already seen this event id, acknowledge without reprocessing.
  const existing = await prisma.subscriptionEvent.findUnique({
    where: { providerEventId },
  });
  if (existing) {
    return res.json({ received: true, duplicate: true });
  }

  const data = event.data ?? {};
  const metadata = (data.metadata ?? {}) as { restaurantId?: string; restaurantSlug?: string };
  const subscriptionId =
    (data.subscription_id as string | undefined) ??
    (data.id as string | undefined) ??
    null;
  const periodEndRaw =
    (data.current_period_end as string | number | undefined) ??
    (data.next_billing_date as string | number | undefined) ??
    null;
  const periodEnd = toDate(periodEndRaw);

  // Locate the restaurant: by explicit metadata first, then by the subscription id we saved
  // when we created the checkout.
  let restaurant = null as Awaited<ReturnType<typeof prisma.restaurant.findUnique>>;
  if (metadata.restaurantId) {
    restaurant = await prisma.restaurant.findUnique({ where: { id: metadata.restaurantId } });
  }
  if (!restaurant && subscriptionId) {
    restaurant = await prisma.restaurant.findFirst({ where: { subscriptionId } });
  }

  if (!restaurant) {
    // Log the event with a synthetic restaurant link absent — but we still want to 200 so Dodo
    // doesn't retry forever.
    console.warn(
      "[billing] webhook could not match a restaurant",
      JSON.stringify({ type: event.type, subscriptionId, metadata })
    );
    return res.json({ received: true, matched: false });
  }

  const nextStatus = mapStatus(event.type, data);

  await prisma.$transaction([
    prisma.subscriptionEvent.create({
      data: {
        restaurantId: restaurant.id,
        provider: "dodo",
        providerEventId,
        type: event.type,
        payload: event as unknown as Prisma.InputJsonValue,
      },
    }),
    prisma.restaurant.update({
      where: { id: restaurant.id },
      data: {
        subscriptionProvider: "dodo",
        ...(subscriptionId ? { subscriptionId } : {}),
        ...(nextStatus ? { subscriptionStatus: nextStatus } : {}),
        ...(periodEnd ? { subscriptionCurrentPeriodEnd: periodEnd } : {}),
      },
    }),
  ]);

  return res.json({ received: true });
}

function toDate(v: string | number | null | undefined): Date | null {
  if (v == null) return null;
  if (typeof v === "number") {
    // Accept seconds or milliseconds
    const ms = v < 10_000_000_000 ? v * 1000 : v;
    return new Date(ms);
  }
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

function mapStatus(
  type: string,
  data: Record<string, unknown>
): "TRIALING" | "ACTIVE" | "PAST_DUE" | "CANCELLED" | null {
  // Map Dodo event types to our internal subscription status. Fall back to the payload's
  // own `status` field where the event type alone is ambiguous.
  const payloadStatus =
    typeof data.status === "string" ? (data.status as string).toLowerCase() : null;

  const t = type.toLowerCase();
  if (t.includes("cancel")) return "CANCELLED";
  if (t.includes("past_due") || t.includes("failed")) return "PAST_DUE";
  if (t.includes("active") || t.includes("renew") || t.includes("succeed")) return "ACTIVE";
  if (t.includes("trial")) return "TRIALING";

  if (payloadStatus === "active") return "ACTIVE";
  if (payloadStatus === "cancelled" || payloadStatus === "canceled") return "CANCELLED";
  if (payloadStatus === "past_due") return "PAST_DUE";
  if (payloadStatus === "trialing") return "TRIALING";

  return null;
}
