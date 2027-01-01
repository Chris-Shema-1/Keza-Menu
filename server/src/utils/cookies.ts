import type { Response } from "express";

import { REFRESH_COOKIE_NAME } from "./tokens.js";

const IS_PROD = process.env.NODE_ENV === "production";

// In production the frontend (Vercel) and the API (Railway) sit on different origins,
// so the refresh cookie must be SameSite=None + Secure to survive the cross-origin
// round-trip. In development it stays SameSite=Lax without Secure so HTTP on localhost
// and the LAN keep working.
const SAME_SITE: "lax" | "none" = IS_PROD ? "none" : "lax";

export const ADMIN_REFRESH_COOKIE_NAME = "kezamenu_admin_refresh";

export function setRefreshCookie(
  res: Response,
  raw: string,
  expiresAt: Date,
): void {
  res.cookie(REFRESH_COOKIE_NAME, raw, {
    httpOnly: true,
    secure: IS_PROD,
    sameSite: SAME_SITE,
    expires: expiresAt,
    path: "/api/auth",
  });
}

export function clearRefreshCookie(res: Response): void {
  res.clearCookie(REFRESH_COOKIE_NAME, {
    httpOnly: true,
    secure: IS_PROD,
    sameSite: SAME_SITE,
    path: "/api/auth",
  });
}

export function setAdminRefreshCookie(
  res: Response,
  raw: string,
  expiresAt: Date,
): void {
  res.cookie(ADMIN_REFRESH_COOKIE_NAME, raw, {
    httpOnly: true,
    secure: IS_PROD,
    sameSite: SAME_SITE,
    expires: expiresAt,
    path: "/api/admin",
  });
}

export function clearAdminRefreshCookie(res: Response): void {
  res.clearCookie(ADMIN_REFRESH_COOKIE_NAME, {
    httpOnly: true,
    secure: IS_PROD,
    sameSite: SAME_SITE,
    path: "/api/admin",
  });
}
