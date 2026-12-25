import type { NotificationType } from "../../generated/prisma/client.js";

import { prisma } from "../../config/prisma.js";
import { emitToUser } from "../../sockets/emitters.js";

type RecipientRole = "MANAGER" | "WAITER" | "CHEF";

interface NotificationInput {
  type: NotificationType;
  title: string;
  message: string;
}

/**
 * Persist one notification row per active recipient user, then push a real-time
 * event to each user's room so an online client bumps its unread badge without
 * refetching. Offline users will see the same rows when they call GET
 * /api/notifications on next load, which is why the DB write happens first.
 *
 * `roles` filters by role within the restaurant (e.g. NEW_ORDER goes to
 * waiters and managers, not chefs). Passing an empty list is a programming
 * error and returns [] without writing anything.
 */
export async function notifyRestaurantStaff(
  restaurantId: string,
  roles: RecipientRole[],
  input: NotificationInput,
) {
  if (roles.length === 0) return [];

  const recipients = await prisma.user.findMany({
    where: {
      restaurantId,
      isActive: true,
      role: { in: roles },
    },
    select: { id: true },
  });

  if (recipients.length === 0) return [];

  // createMany returns a count; fetch the inserted rows so the socket event
  // carries an id the client can use for optimistic mark-read.
  const createdAt = new Date();
  await prisma.notification.createMany({
    data: recipients.map((r) => ({
      restaurantId,
      userId: r.id,
      type: input.type,
      title: input.title,
      message: input.message,
      createdAt,
    })),
  });

  const rows = await prisma.notification.findMany({
    where: {
      restaurantId,
      userId: { in: recipients.map((r) => r.id) },
      createdAt,
      type: input.type,
    },
    select: {
      id: true,
      userId: true,
      type: true,
      title: true,
      message: true,
      createdAt: true,
      readAt: true,
    },
  });

  for (const row of rows) {
    emitToUser(row.userId, "notification:new", {
      id: row.id,
      type: row.type,
      title: row.title,
      message: row.message,
      createdAt: row.createdAt.toISOString(),
      readAt: null,
    });
  }

  return rows;
}
