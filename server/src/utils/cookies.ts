import type { Response } from "express";

import { REFRESH_COOKIE_NAME } from "./tokens.js";

const IS_PROD = process.env.NODE_ENV === "production";

export function setRefreshCookie(
  res: Response,
  raw: string,
  expiresAt: Date
): void {
  res.cookie(REFRESH_COOKIE_NAME, raw, {
    httpOnly: true,
    secure: IS_PROD,
    sameSite: "lax",
    expires: expiresAt,
    path: "/api/auth",
  });
}

export function clearRefreshCookie(res: Response): void {
  res.clearCookie(REFRESH_COOKIE_NAME, {
    httpOnly: true,
    secure: IS_PROD,
    sameSite: "lax",
    path: "/api/auth",
  });
}
