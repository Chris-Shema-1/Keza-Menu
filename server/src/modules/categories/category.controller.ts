import type { Request, Response } from "express";

import { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../config/prisma.js";
import { recordAudit, getRequestIp } from "../../utils/audit.js";
import {
  createCategorySchema,
  updateCategorySchema,
} from "./category.validation.js";

function categorySelect() {
  return {
    id: true,
    name: true,
    description: true,
    sortOrder: true,
    isActive: true,
    createdAt: true,
    updatedAt: true,
  } as const;
}

export async function listCategories(req: Request, res: Response) {
  const { restaurantId } = req.auth!;
  const includeCount = req.query.includeItemCount === "true";

  try {
    const categories = await prisma.menuCategory.findMany({
      where: { restaurantId },
      select: {
        ...categorySelect(),
        ...(includeCount
          ? { _count: { select: { menuItems: true } } }
          : {}),
      },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    });

    const shaped = categories.map((c) => {
      const base = {
        id: c.id,
        name: c.name,
        description: c.description,
        sortOrder: c.sortOrder,
        isActive: c.isActive,
        createdAt: c.createdAt,
        updatedAt: c.updatedAt,
      };
      const withCount = c as typeof c & { _count?: { menuItems: number } };
      return includeCount
        ? { ...base, menuItemCount: withCount._count?.menuItems ?? 0 }
        : base;
    });

    return res.json({ categories: shaped });
  } catch (error) {
    console.error("List categories error:", error);
    return res.status(500).json({ message: "Unable to list categories." });
  }
}

export async function getCategory(req: Request, res: Response) {
  const { restaurantId } = req.auth!;
  const id = String(req.params.id);
  try {
    const category = await prisma.menuCategory.findFirst({
      where: { id, restaurantId },
      select: {
        ...categorySelect(),
        _count: { select: { menuItems: true } },
      },
    });
    if (!category) return res.status(404).json({ message: "Category not found." });
    return res.json({
      category: {
        id: category.id,
        name: category.name,
        description: category.description,
        sortOrder: category.sortOrder,
        isActive: category.isActive,
        createdAt: category.createdAt,
        updatedAt: category.updatedAt,
        menuItemCount: category._count.menuItems,
      },
    });
  } catch (error) {
    console.error("Get category error:", error);
    return res.status(500).json({ message: "Unable to load category." });
  }
}

export async function createCategory(req: Request, res: Response) {
  const parsed = createCategorySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      message: "Invalid category.",
      errors: parsed.error.flatten().fieldErrors,
    });
  }

  const { restaurantId, userId } = req.auth!;

  try {
    const sortOrder =
      parsed.data.sortOrder ??
      ((await prisma.menuCategory.aggregate({
        where: { restaurantId },
        _max: { sortOrder: true },
      }))._max.sortOrder ?? -1) + 1;

    const category = await prisma.$transaction(async (tx) => {
      const created = await tx.menuCategory.create({
        data: {
          restaurantId,
          name: parsed.data.name,
          description: parsed.data.description ?? null,
          sortOrder,
          isActive: parsed.data.isActive ?? true,
        },
        select: categorySelect(),
      });
      await recordAudit({
        restaurantId,
        actorId: userId,
        action: "CATEGORY_CREATED",
        entityType: "MENU_CATEGORY",
        entityId: created.id,
        details: { name: created.name },
        ipAddress: getRequestIp(req),
        tx,
      });
      return created;
    });

    return res.status(201).json({ message: "Category created.", category });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return res.status(409).json({
        message: "A category with this name already exists.",
      });
    }
    console.error("Create category error:", error);
    return res.status(500).json({ message: "Unable to create category." });
  }
}

export async function updateCategory(req: Request, res: Response) {
  const parsed = updateCategorySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      message: "Invalid category update.",
      errors: parsed.error.flatten().fieldErrors,
    });
  }
  const { restaurantId, userId } = req.auth!;
  const id = String(req.params.id);

  try {
    const existing = await prisma.menuCategory.findFirst({
      where: { id, restaurantId },
      select: { id: true },
    });
    if (!existing) return res.status(404).json({ message: "Category not found." });

    const updated = await prisma.$transaction(async (tx) => {
      const u = await tx.menuCategory.update({
        where: { id },
        data: {
          ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
          ...(parsed.data.description !== undefined
            ? { description: parsed.data.description }
            : {}),
          ...(parsed.data.sortOrder !== undefined
            ? { sortOrder: parsed.data.sortOrder }
            : {}),
          ...(parsed.data.isActive !== undefined
            ? { isActive: parsed.data.isActive }
            : {}),
        },
        select: categorySelect(),
      });
      await recordAudit({
        restaurantId,
        actorId: userId,
        action: "CATEGORY_UPDATED",
        entityType: "MENU_CATEGORY",
        entityId: id,
        details: parsed.data as Record<string, unknown>,
        ipAddress: getRequestIp(req),
        tx,
      });
      return u;
    });

    return res.json({ message: "Category updated.", category: updated });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return res
        .status(409)
        .json({ message: "A category with this name already exists." });
    }
    console.error("Update category error:", error);
    return res.status(500).json({ message: "Unable to update category." });
  }
}

export async function deleteCategory(req: Request, res: Response) {
  const { restaurantId, userId } = req.auth!;
  const id = String(req.params.id);

  try {
    const category = await prisma.menuCategory.findFirst({
      where: { id, restaurantId },
      include: { _count: { select: { menuItems: true } } },
    });
    if (!category) return res.status(404).json({ message: "Category not found." });

    if (category._count.menuItems > 0) {
      return res.status(409).json({
        message:
          "Cannot delete this category while it still contains menu items. Move or delete those items first, or deactivate the category instead.",
        menuItemCount: category._count.menuItems,
      });
    }

    await prisma.$transaction(async (tx) => {
      await tx.menuCategory.delete({ where: { id } });
      await recordAudit({
        restaurantId,
        actorId: userId,
        action: "CATEGORY_DELETED",
        entityType: "MENU_CATEGORY",
        entityId: id,
        details: { name: category.name },
        ipAddress: getRequestIp(req),
        tx,
      });
    });

    return res.json({ message: "Category deleted." });
  } catch (error) {
    console.error("Delete category error:", error);
    return res.status(500).json({ message: "Unable to delete category." });
  }
}
