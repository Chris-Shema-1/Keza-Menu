import type { Request, Response } from "express";

import { prisma } from "../../config/prisma.js";

export async function getOverview(req: Request, res: Response) {
  const { restaurantId } = req.auth!;

  try {
    const [
      restaurant,
      totalCategories,
      totalMenuItems,
      availableMenuItems,
      totalTables,
      activeTables,
      totalStaff,
      staffByRole,
      openSessions,
      pendingPaymentRequests,
      recentOrders,
    ] = await Promise.all([
      prisma.restaurant.findUnique({
        where: { id: restaurantId },
        select: { id: true, name: true, currency: true },
      }),
      prisma.menuCategory.count({ where: { restaurantId } }),
      prisma.menuItem.count({ where: { restaurantId } }),
      prisma.menuItem.count({ where: { restaurantId, isAvailable: true } }),
      prisma.diningTable.count({ where: { restaurantId } }),
      prisma.diningTable.count({ where: { restaurantId, isActive: true } }),
      prisma.user.count({ where: { restaurantId } }),
      prisma.user.groupBy({
        by: ["role"],
        where: { restaurantId },
        _count: { role: true },
      }),
      prisma.tableSession.count({
        where: { restaurantId, status: "OPEN" },
      }),
      prisma.paymentRequest.count({
        where: { restaurantId, status: { in: ["PENDING", "ACKNOWLEDGED"] } },
      }),
      prisma.order.findMany({
        where: { restaurantId },
        orderBy: { createdAt: "desc" },
        take: 5,
        select: {
          id: true,
          orderNumber: true,
          status: true,
          createdAt: true,
          session: { select: { table: { select: { name: true } } } },
        },
      }),
    ]);

    return res.json({
      restaurant,
      stats: {
        totalCategories,
        totalMenuItems,
        availableMenuItems,
        unavailableMenuItems: totalMenuItems - availableMenuItems,
        totalTables,
        activeTables,
        totalStaff,
        staffByRole: staffByRole.reduce<Record<string, number>>((acc, r) => {
          acc[r.role] = r._count.role;
          return acc;
        }, {}),
        openSessions,
        pendingPaymentRequests,
      },
      recentOrders: recentOrders.map((o) => ({
        id: o.id,
        orderNumber: o.orderNumber,
        status: o.status,
        createdAt: o.createdAt.toISOString(),
        tableName: o.session?.table?.name ?? "—",
      })),
    });
  } catch (error) {
    console.error("Overview error:", error);
    return res.status(500).json({ message: "Unable to load overview." });
  }
}
