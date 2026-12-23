import type { Request, Response } from "express";

import { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../config/prisma.js";
import { recordAudit, getRequestIp } from "../../utils/audit.js";
import {
  createMenuItemSchema,
  updateMenuItemSchema,
} from "./menuItem.validation.js";

function menuItemSelect() {
  return {
    id: true,
    categoryId: true,
    name: true,
    description: true,
    price: true,
    imageUrl: true,
    type: true,
    isAvailable: true,
    createdAt: true,
    updatedAt: true,
  } as const;
}

function toDto(item: {
  id: string;
  categoryId: string;
  name: string;
  description: string | null;
  price: Prisma.Decimal | string | number;
  imageUrl: string | null;
  type: "FOOD" | "DRINK" | "OTHER";
  isAvailable: boolean;
  createdAt: Date;
  updatedAt: Date;
  category?: { id: string; name: string } | null;
}) {
  return {
    id: item.id,
    categoryId: item.categoryId,
    categoryName: item.category?.name ?? null,
    name: item.name,
    description: item.description,
    price: new Prisma.Decimal(item.price).toFixed(2),
    imageUrl: item.imageUrl,
    type: item.type,
    isAvailable: item.isAvailable,
    createdAt: item.createdAt.toISOString(),
    updatedAt: item.updatedAt.toISOString(),
  };
}

export async function listMenuItems(req: Request, res: Response) {
  const { restaurantId } = req.auth!;
  const { category, available, type, q } = req.query as Record<string, string>;

  const where: Prisma.MenuItemWhereInput = { restaurantId };
  if (category) where.categoryId = String(category);
  if (available === "true") where.isAvailable = true;
  if (available === "false") where.isAvailable = false;
  if (type && ["FOOD", "DRINK", "OTHER"].includes(type)) {
    where.type = type as "FOOD" | "DRINK" | "OTHER";
  }
  if (q && q.trim().length > 0) {
    where.OR = [
      { name: { contains: q, mode: "insensitive" } },
      { description: { contains: q, mode: "insensitive" } },
    ];
  }

  try {
    const items = await prisma.menuItem.findMany({
      where,
      select: {
        ...menuItemSelect(),
        category: { select: { id: true, name: true } },
      },
      orderBy: [{ isAvailable: "desc" }, { name: "asc" }],
    });
    return res.json({ items: items.map((i) => toDto(i)) });
  } catch (error) {
    console.error("List menu items error:", error);
    return res.status(500).json({ message: "Unable to list menu items." });
  }
}

export async function getMenuItem(req: Request, res: Response) {
  const { restaurantId } = req.auth!;
  const id = String(req.params.id);
  try {
    const item = await prisma.menuItem.findFirst({
      where: { id, restaurantId },
      select: {
        ...menuItemSelect(),
        category: { select: { id: true, name: true } },
      },
    });
    if (!item) return res.status(404).json({ message: "Menu item not found." });
    return res.json({ item: toDto(item) });
  } catch (error) {
    console.error("Get menu item error:", error);
    return res.status(500).json({ message: "Unable to load menu item." });
  }
}

export async function createMenuItem(req: Request, res: Response) {
  const parsed = createMenuItemSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      message: "Invalid menu item.",
      errors: parsed.error.flatten().fieldErrors,
    });
  }
  const { restaurantId, userId } = req.auth!;
  const { categoryId, name, description, price, imageUrl, type, isAvailable } =
    parsed.data;

  try {
    // Confirm category belongs to this restaurant.
    const category = await prisma.menuCategory.findFirst({
      where: { id: categoryId, restaurantId },
      select: { id: true },
    });
    if (!category) {
      return res.status(400).json({
        message: "Selected category does not belong to this restaurant.",
      });
    }

    const created = await prisma.$transaction(async (tx) => {
      const item = await tx.menuItem.create({
        data: {
          restaurantId,
          categoryId,
          name,
          description: description ?? null,
          price: new Prisma.Decimal(price),
          imageUrl: imageUrl && imageUrl.length > 0 ? imageUrl : null,
          type: type ?? "FOOD",
          isAvailable: isAvailable ?? true,
        },
        select: {
          ...menuItemSelect(),
          category: { select: { id: true, name: true } },
        },
      });
      await recordAudit({
        restaurantId,
        actorId: userId,
        action: "MENU_ITEM_CREATED",
        entityType: "MENU_ITEM",
        entityId: item.id,
        details: { name: item.name, price: toDto(item).price },
        ipAddress: getRequestIp(req),
        tx,
      });
      return item;
    });

    return res.status(201).json({ message: "Menu item created.", item: toDto(created) });
  } catch (error) {
    console.error("Create menu item error:", error);
    return res.status(500).json({ message: "Unable to create menu item." });
  }
}

export async function updateMenuItem(req: Request, res: Response) {
  const parsed = updateMenuItemSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      message: "Invalid update.",
      errors: parsed.error.flatten().fieldErrors,
    });
  }
  const { restaurantId, userId } = req.auth!;
  const id = String(req.params.id);
  const data = parsed.data;

  try {
    const existing = await prisma.menuItem.findFirst({
      where: { id, restaurantId },
      select: { id: true },
    });
    if (!existing) return res.status(404).json({ message: "Menu item not found." });

    // If category changes, verify it belongs to this restaurant.
    if (data.categoryId) {
      const cat = await prisma.menuCategory.findFirst({
        where: { id: data.categoryId, restaurantId },
        select: { id: true },
      });
      if (!cat) {
        return res.status(400).json({
          message: "Selected category does not belong to this restaurant.",
        });
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      const item = await tx.menuItem.update({
        where: { id },
        data: {
          ...(data.categoryId !== undefined ? { categoryId: data.categoryId } : {}),
          ...(data.name !== undefined ? { name: data.name } : {}),
          ...(data.description !== undefined
            ? { description: data.description }
            : {}),
          ...(data.price !== undefined
            ? { price: new Prisma.Decimal(data.price) }
            : {}),
          ...(data.imageUrl !== undefined
            ? { imageUrl: data.imageUrl && data.imageUrl.length > 0 ? data.imageUrl : null }
            : {}),
          ...(data.type !== undefined ? { type: data.type } : {}),
          ...(data.isAvailable !== undefined
            ? { isAvailable: data.isAvailable }
            : {}),
        },
        select: {
          ...menuItemSelect(),
          category: { select: { id: true, name: true } },
        },
      });
      await recordAudit({
        restaurantId,
        actorId: userId,
        action: "MENU_ITEM_UPDATED",
        entityType: "MENU_ITEM",
        entityId: id,
        details: data as Record<string, unknown>,
        ipAddress: getRequestIp(req),
        tx,
      });
      return item;
    });

    return res.json({ message: "Menu item updated.", item: toDto(updated) });
  } catch (error) {
    console.error("Update menu item error:", error);
    return res.status(500).json({ message: "Unable to update menu item." });
  }
}

export async function deleteMenuItem(req: Request, res: Response) {
  const { restaurantId, userId } = req.auth!;
  const id = String(req.params.id);

  try {
    const existing = await prisma.menuItem.findFirst({
      where: { id, restaurantId },
      select: { id: true, name: true },
    });
    if (!existing) return res.status(404).json({ message: "Menu item not found." });

    await prisma.$transaction(async (tx) => {
      await tx.menuItem.delete({ where: { id } });
      await recordAudit({
        restaurantId,
        actorId: userId,
        action: "MENU_ITEM_DELETED",
        entityType: "MENU_ITEM",
        entityId: id,
        details: { name: existing.name },
        ipAddress: getRequestIp(req),
        tx,
      });
    });
    return res.json({ message: "Menu item deleted." });
  } catch (error) {
    // FK violation when OrderItems reference this menu item -> protect history.
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2003"
    ) {
      return res.status(409).json({
        message:
          "This item has historical orders and cannot be deleted. Mark it unavailable instead to remove it from the live menu while preserving past sales.",
      });
    }
    console.error("Delete menu item error:", error);
    return res.status(500).json({ message: "Unable to delete menu item." });
  }
}
