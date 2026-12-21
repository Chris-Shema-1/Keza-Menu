import type { Request, Response } from "express";
import bcrypt from "bcryptjs";
import jwt, { type SignOptions } from "jsonwebtoken";

import { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../config/prisma.js";
import { loginSchema, registerSchema } from "./auth.validation.js";

const JWT_SECRET = process.env.JWT_SECRET;

if (!JWT_SECRET || JWT_SECRET.length < 32) {
  throw new Error("JWT_SECRET must be configured with at least 32 characters.");
}

const JWT_EXPIRES_IN = (process.env.JWT_EXPIRES_IN ||
  "1d") as SignOptions["expiresIn"];

function createSlug(name: string): string {
  const base = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);

  return base || "restaurant";
}

function createAccessToken(user: {
  id: string;
  restaurantId: string;
  role: string;
}) {
  return jwt.sign(
    {
      userId: user.id,
      restaurantId: user.restaurantId,
      role: user.role,
    },
    JWT_SECRET!,
    { expiresIn: JWT_EXPIRES_IN }
  );
}

export async function register(req: Request, res: Response) {
  const parsed = registerSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      message: "Invalid registration details.",
      errors: parsed.error.flatten(),
    });
  }

  const { restaurantName, managerName, email, password, phone } = parsed.data;

  try {
    const passwordHash = await bcrypt.hash(password, 12);
    const slug = createSlug(restaurantName);

    const result = await prisma.$transaction(async (tx) => {
      const restaurant = await tx.restaurant.create({
        data: {
          name: restaurantName,
          slug,
          email,
          phone,
        },
      });

      const user = await tx.user.create({
        data: {
          restaurantId: restaurant.id,
          name: managerName,
          email,
          passwordHash,
          role: "MANAGER",
        },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          restaurantId: true,
        },
      });

      return { restaurant, user };
    });

    const accessToken = createAccessToken(result.user);

    return res.status(201).json({
      message: "Restaurant registered successfully.",
      accessToken,
      user: result.user,
      restaurant: {
        id: result.restaurant.id,
        name: result.restaurant.name,
        slug: result.restaurant.slug,
        currency: result.restaurant.currency,
      },
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return res.status(409).json({
        message:
          "A restaurant with this name or an account with this email already exists.",
      });
    }

    console.error("Registration error:", error);

    return res.status(500).json({
      message: "Unable to register restaurant.",
    });
  }
}

export async function login(req: Request, res: Response) {
  const parsed = loginSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      message: "Invalid login details.",
      errors: parsed.error.flatten(),
    });
  }

  const { restaurantSlug, email, password } = parsed.data;

  try {
    const user = await prisma.user.findFirst({
      where: {
        email,
        isActive: true,
        restaurant: {
          slug: restaurantSlug.toLowerCase(),
        },
      },
      include: {
        restaurant: {
          select: {
            id: true,
            name: true,
            slug: true,
            currency: true,
          },
        },
      },
    });

    if (!user) {
      return res.status(401).json({
        message: "Invalid restaurant, email, or password.",
      });
    }

    const passwordMatches = await bcrypt.compare(password, user.passwordHash);

    if (!passwordMatches) {
      return res.status(401).json({
        message: "Invalid restaurant, email, or password.",
      });
    }

    const accessToken = createAccessToken(user);

    return res.status(200).json({
      message: "Login successful.",
      accessToken,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        restaurantId: user.restaurantId,
      },
      restaurant: user.restaurant,
    });
  } catch (error) {
    console.error("Login error:", error);

    return res.status(500).json({
      message: "Unable to log in.",
    });
  }
}
