import type { Request, Response, NextFunction } from "express";
import { prisma } from "../config/prisma.js";
import { summarize } from "../modules/billing/billing.service.js";

/**
 * Block write operations when the restaurant's subscription has lapsed (no active
 * subscription AND trial has expired AND no grace-period credit remains).
 *
 * Reads only happen for authenticated managers, so scope is already tight. SUPER_ADMIN
 * platform operators bypass this — they may be fixing a broken restaurant.
 */
export async function requireActiveSubscription(
  req: Request,
  res: Response,
  next: NextFunction
) {
  if (!req.auth) return res.status(401).json({ message: "Authentication required." });
  if (req.auth.role === "SUPER_ADMIN") return next();

  const restaurant = await prisma.restaurant.findUnique({
    where: { id: req.auth.restaurantId },
  });
  if (!restaurant) return res.status(404).json({ message: "Restaurant not found." });

  const summary = summarize(restaurant);
  if (summary.entitled) return next();

  return res.status(402).json({
    message: "Subscription required.",
    billing: summary,
  });
}

/**
 * Block only mutating HTTP methods (POST, PATCH, PUT, DELETE). Reads stay open so a lapsed
 * manager can still see their dashboard, their current menu, their tables, and the banner
 * that tells them what to do.
 */
export function requireActiveSubscriptionForWrites(
  req: import("express").Request,
  res: import("express").Response,
  next: import("express").NextFunction
) {
  if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") {
    return next();
  }
  return requireActiveSubscription(req, res, next);
}

