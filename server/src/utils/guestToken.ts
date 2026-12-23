import jwt, { type SignOptions, type JwtPayload } from "jsonwebtoken";

const JWT_SECRET = process.env.JWT_SECRET;

if (!JWT_SECRET || JWT_SECRET.length < 32) {
  throw new Error("JWT_SECRET must be configured with at least 32 characters.");
}

export interface GuestTokenClaims {
  scope: "guest";
  sessionId: string;
  restaurantId: string;
  tableId: string;
  qrToken: string;
}

const GUEST_TOKEN_TTL: SignOptions["expiresIn"] = "12h";

export function signGuestToken(claims: GuestTokenClaims): string {
  return jwt.sign(claims, JWT_SECRET!, { expiresIn: GUEST_TOKEN_TTL });
}

export function verifyGuestToken(raw: string): GuestTokenClaims {
  const decoded = jwt.verify(raw, JWT_SECRET!) as JwtPayload & GuestTokenClaims;

  if (
    decoded.scope !== "guest" ||
    typeof decoded.sessionId !== "string" ||
    typeof decoded.restaurantId !== "string" ||
    typeof decoded.tableId !== "string" ||
    typeof decoded.qrToken !== "string"
  ) {
    throw new Error("Guest token is missing required claims.");
  }

  return {
    scope: "guest",
    sessionId: decoded.sessionId,
    restaurantId: decoded.restaurantId,
    tableId: decoded.tableId,
    qrToken: decoded.qrToken,
  };
}
