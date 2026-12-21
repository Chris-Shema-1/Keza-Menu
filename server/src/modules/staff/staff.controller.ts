import type { Request, Response } from "express";
import bcrypt from "bcryptjs";

import { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../config/prisma.js";
import { recordAudit, getRequestIp } from "../../utils/audit.js";
import {
  createStaffSchema,
  staffRoleSchema,
  staffStatusSchema,
} from "./staff.validation.js";

export async function getStaff(req: Request, res: Response) {
  try {
    const staff = await prisma.user.findMany({
      where: { restaurantId: req.auth!.restaurantId },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        isActive: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
    });

    return res.json({ staff });
  } catch (error) {
    console.error("Get staff error:", error);
    return res.status(500).json({ message: "Unable to retrieve staff." });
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

  const ip = getRequestIp(req);

  try {
    const { name, email, password, role } = parsed.data;
    const passwordHash = await bcrypt.hash(password, 12);

    const staff = await prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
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

      await recordAudit({
        restaurantId: req.auth!.restaurantId,
        actorId: req.auth!.userId,
        action: "STAFF_CREATED",
        entityType: "USER",
        entityId: created.id,
        details: { role: created.role, email: created.email },
        ipAddress: ip,
        tx,
      });

      return created;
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

export async function updateStaffStatus(req: Request, res: Response) {
  const parsed = staffStatusSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      message: "Invalid status update.",
      errors: parsed.error.flatten(),
    });
  }

  const targetId = String(req.params.id);
  const { isActive } = parsed.data;
  const ip = getRequestIp(req);

  if (targetId === req.auth!.userId) {
    return res.status(400).json({
      message: "You cannot change your own active status.",
    });
  }

  try {
    const target = await prisma.user.findFirst({
      where: {
        id: targetId,
        restaurantId: req.auth!.restaurantId,
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        isActive: true,
      },
    });

    if (!target) {
      return res.status(404).json({ message: "Staff member not found." });
    }

    if (target.isActive === isActive) {
      return res.status(200).json({
        message: "No status change applied.",
        staff: target,
      });
    }

    if (!isActive && target.role === "MANAGER") {
      const activeManagers = await prisma.user.count({
        where: {
          restaurantId: req.auth!.restaurantId,
          role: "MANAGER",
          isActive: true,
        },
      });

      if (activeManagers <= 1) {
        return res.status(400).json({
          message: "Cannot deactivate the last active manager.",
        });
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id: target.id },
        data: {
          isActive,
          ...(isActive ? { failedLoginAttempts: 0, lockedUntil: null } : {}),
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

      if (!isActive) {
        await tx.refreshToken.updateMany({
          where: {
            userId: target.id,
            restaurantId: req.auth!.restaurantId,
            revokedAt: null,
          },
          data: { revokedAt: new Date() },
        });
      }

      await recordAudit({
        restaurantId: req.auth!.restaurantId,
        actorId: req.auth!.userId,
        action: isActive ? "STAFF_ACTIVATED" : "STAFF_DEACTIVATED",
        entityType: "USER",
        entityId: target.id,
        details: {
          previousStatus: target.isActive,
          newStatus: isActive,
        },
        ipAddress: ip,
        tx,
      });

      return user;
    });

    return res.status(200).json({
      message: isActive
        ? "Staff account activated."
        : "Staff account deactivated.",
      staff: updated,
    });
  } catch (error) {
    console.error("Update staff status error:", error);
    return res.status(500).json({
      message: "Unable to update staff status.",
    });
  }
}

export async function updateStaffRole(req: Request, res: Response) {
  const parsed = staffRoleSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      message: "Invalid role update.",
      errors: parsed.error.flatten(),
    });
  }

  const targetId = String(req.params.id);
  const { role } = parsed.data;
  const ip = getRequestIp(req);

  if (targetId === req.auth!.userId) {
    return res.status(400).json({
      message: "You cannot change your own role.",
    });
  }

  try {
    const target = await prisma.user.findFirst({
      where: {
        id: targetId,
        restaurantId: req.auth!.restaurantId,
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        isActive: true,
      },
    });

    if (!target) {
      return res.status(404).json({ message: "Staff member not found." });
    }

    if (target.role === "MANAGER") {
      return res.status(400).json({
        message: "Cannot change a manager's role through this endpoint.",
      });
    }

    if (!target.isActive) {
      return res.status(400).json({
        message: "Cannot change the role of a deactivated account.",
      });
    }

    if (target.role === role) {
      return res.status(200).json({
        message: "No role change applied.",
        staff: target,
      });
    }

    const updated = await prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id: target.id },
        data: { role },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          isActive: true,
          createdAt: true,
        },
      });

      await recordAudit({
        restaurantId: req.auth!.restaurantId,
        actorId: req.auth!.userId,
        action: "STAFF_ROLE_CHANGED",
        entityType: "USER",
        entityId: target.id,
        details: { previousRole: target.role, newRole: role },
        ipAddress: ip,
        tx,
      });

      return user;
    });

    return res.status(200).json({
      message: "Staff role updated.",
      staff: updated,
    });
  } catch (error) {
    console.error("Update staff role error:", error);
    return res.status(500).json({
      message: "Unable to update staff role.",
    });
  }
}
