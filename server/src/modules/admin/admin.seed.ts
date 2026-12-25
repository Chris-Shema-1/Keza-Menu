/**
 * Platform admin seed.
 *
 * Idempotent. Creates:
 *   - A sentinel "platform" Restaurant (slug="_platform", isActive=false so it
 *     never surfaces in public listings or the admin's own restaurant list).
 *     It exists only because User.restaurantId is required and the composite
 *     unique constraints (restaurantId, email) and (id, restaurantId) assume
 *     a real restaurant row. The SUPER_ADMIN sits in that sentinel.
 *   - One SUPER_ADMIN user, with credentials taken from env (override) or
 *     from safe local-dev defaults.
 *
 * Called at server startup and also exported as a standalone script so the
 * operator can rerun it after rotating the admin password via env.
 */

import bcrypt from "bcryptjs";

import { prisma } from "../../config/prisma.js";

export const PLATFORM_RESTAURANT_SLUG = "_platform";

const DEFAULT_ADMIN_EMAIL = "admin@keza-menu.com";
const DEFAULT_ADMIN_PASSWORD = "KezaAdmin@2026!";
const DEFAULT_ADMIN_NAME = "Platform Admin";

export async function ensurePlatformAdmin(): Promise<{
  restaurantId: string;
  adminId: string;
  created: boolean;
}> {
  const adminEmail = (process.env.PLATFORM_ADMIN_EMAIL || DEFAULT_ADMIN_EMAIL).toLowerCase();
  const adminPassword = process.env.PLATFORM_ADMIN_PASSWORD || DEFAULT_ADMIN_PASSWORD;
  const adminName = process.env.PLATFORM_ADMIN_NAME || DEFAULT_ADMIN_NAME;

  // 1. Ensure the sentinel restaurant.
  const platform = await prisma.restaurant.upsert({
    where: { slug: PLATFORM_RESTAURANT_SLUG },
    update: {},
    create: {
      slug: PLATFORM_RESTAURANT_SLUG,
      name: "Keza-Menu Platform",
      // Flag it off so it never appears as a real restaurant. The admin's
      // identity is checked by role, not by restaurant.isActive.
      isActive: false,
    },
  });

  // 2. Find or create the admin user in that sentinel restaurant.
  const existing = await prisma.user.findFirst({
    where: {
      restaurantId: platform.id,
      role: "SUPER_ADMIN",
    },
    select: { id: true, email: true },
  });

  if (existing) {
    return { restaurantId: platform.id, adminId: existing.id, created: false };
  }

  const passwordHash = await bcrypt.hash(adminPassword, 12);

  const admin = await prisma.user.create({
    data: {
      restaurantId: platform.id,
      name: adminName,
      email: adminEmail,
      passwordHash,
      role: "SUPER_ADMIN",
      isActive: true,
    },
    select: { id: true },
  });

  return { restaurantId: platform.id, adminId: admin.id, created: true };
}

// Allow running directly:  node --loader tsx server/src/modules/admin/admin.seed.ts
// (The server also calls ensurePlatformAdmin() on startup.)
if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, "/")}`) {
  ensurePlatformAdmin()
    .then(({ created, adminId }) => {
      if (created) {
        console.log(`Platform admin created: ${adminId}`);
      } else {
        console.log("Platform admin already exists.");
      }
      return prisma.$disconnect();
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
