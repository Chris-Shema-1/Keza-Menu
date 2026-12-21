import type { Request, Response } from "express";
import bcrypt from "bcryptjs";

import { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../config/prisma.js";
import { createStaffSchema } from "./staff.validation.js";

export async function getStaff(req: Request, res: Response) {
  try {
    const staff = await prisma.user.findMany({
      where: {
        restaurantId: req.auth!.restaurantId,
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        isActive: true,
        createdAt: true,
      },
      orderBy: {
        createdAt: "desc",
      },
    });

    return res.json({ staff });
  } catch (error) {
    console.error("Get staff error:", error);

    return res.status(500).json({
      message: "Unable to retrieve staff.",
    });
  }
}

export async function createStaff(req: Request, res: Response) {
  const parsed = createStaffSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      message: "Invalid staff details.",
      errors: parsed.error.flatten(),
    });
  }

  try {
    const { name, email, password, role } = parsed.data;

    const passwordHash = await bcrypt.hash(password, 12);

    const staff = await prisma.user.create({
      data: {
        restaurantId: req.auth!.restaurantId,
        name,
        email,
        passwordHash,
        role,
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        isActive: true,
        createdAt: true,
      },
    });

    return res.status(201).json({
      message: "Staff account created successfully.",
      staff,
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return res.status(409).json({
        message: "This email is already registered in your restaurant.",
      });
    }

    console.error("Create staff error:", error);

    return res.status(500).json({
      message: "Unable to create staff account.",
    });
  }
}
