import type { Request, Response } from "express";
import { prisma } from "../../config/prisma.js";
import { createSubscriptionCheckout, dodoConfigured } from "./dodo.client.js";
import { getSummary } from "./billing.service.js";
import { recordAudit, getRequestIp } from "../../utils/audit.js";

/**
 * Manager-only: current subscription state for this restaurant.
 */
export async function getBillingStatus(req: Request, res: Response) {
  const { restaurantId } = req.auth!;
  const summary = await getSummary(restaurantId);
  if (!summary) return res.status(404).json({ message: "Restaurant not found." });
  return res.json({ billing: summary });
}

/**
 * Manager-only: create a Dodo checkout session for the $0.10/mo subscription and return
 * the hosted URL. The frontend opens it in a new tab.
 */
export async function startCheckout(req: Request, res: Response) {
  const { restaurantId, userId } = req.auth!;

  if (!dodoConfigured()) {
    return res.status(503).json({
      message:
        "Billing provider is not configured on this server. Ask the platform administrator to set DODO_API_KEY and DODO_PRODUCT_ID.",
    });
  }

  const restaurant = await prisma.restaurant.findUnique({
    where: { id: restaurantId },
    include: {
      users: {
        where: { id: userId, role: "MANAGER" },
        select: { email: true, name: true },
        take: 1,
      },
    },
  });
  if (!restaurant) return res.status(404).json({ message: "Restaurant not found." });

  const manager = restaurant.users[0];
  if (!manager) {
    return res.status(403).json({ message: "Only the restaurant manager can start checkout." });
  }

  const appUrl = process.env.APP_URL ?? process.env.CLIENT_URL ?? "http://localhost:5173";
  const successUrl = `${appUrl}/r/${restaurant.slug}/manager/billing?checkout=success`;
  const cancelUrl = `${appUrl}/r/${restaurant.slug}/manager/billing?checkout=cancelled`;

  try {
    const result = await createSubscriptionCheckout({
      restaurantId: restaurant.id,
      restaurantSlug: restaurant.slug,
      managerEmail: restaurant.email ?? manager.email,
      managerName: manager.name,
      successUrl,
      cancelUrl,
    });

    // Remember which subscription id this restaurant is attached to as soon as we know it,
    // so a webhook that arrives before the user returns can still match.
    if (result.subscriptionId) {
      await prisma.restaurant.update({
        where: { id: restaurant.id },
        data: {
          subscriptionProvider: "dodo",
          subscriptionId: result.subscriptionId,
        },
      });
    }

    await recordAudit({
      restaurantId: restaurant.id,
      actorId: userId,
      action: "BILLING_CHECKOUT_STARTED",
      entityType: "RESTAURANT",
      entityId: restaurant.id,
      details: { subscriptionId: result.subscriptionId ?? null, provider: "dodo" },
      ipAddress: getRequestIp(req),
    });

    return res.json({ url: result.url });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown billing error";
    console.error("[billing] checkout failed:", message);
    return res.status(502).json({ message: "Could not start checkout. Try again shortly." });
  }
}
