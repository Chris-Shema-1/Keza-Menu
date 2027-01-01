import "dotenv/config";

import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import { createServer } from "http";
import { Server } from "socket.io";

import { prisma } from "./config/prisma.js";
import authRoutes from "./modules/auth/auth.routes.js";
import restaurantRoutes from "./modules/restaurants/restaurant.routes.js";
import staffRoutes from "./modules/staff/staff.routes.js";
import publicRoutes from "./modules/public/public.routes.js";
import guestRoutes from "./modules/guest/guest.routes.js";
import paymentRoutes from "./modules/payments/payment.routes.js";
import categoryRoutes from "./modules/categories/category.routes.js";
import menuItemRoutes from "./modules/menu-items/menuItem.routes.js";
import tableRoutes from "./modules/tables/table.routes.js";
import managerRoutes from "./modules/manager/manager.routes.js";
import { kitchenRouter, serviceRouter, sessionRouter } from "./modules/orders/orders.routes.js";
import notificationRoutes from "./modules/notifications/notification.routes.js";
import adminRoutes from "./modules/admin/admin.routes.js";
import billingRoutes from "./modules/billing/billing.routes.js";
import { handleDodoWebhook } from "./modules/billing/billing.webhook.js";
import { ensurePlatformAdmin } from "./modules/admin/admin.seed.js";
import { installSocketAuth } from "./sockets/auth.js";

const app = express();
const httpServer = createServer(app);

const PORT = Number(process.env.PORT) || 5000;
const CLIENT_URL = process.env.CLIENT_URL || "http://localhost:5173";

// Behind Railway / Fly / any TLS-terminating proxy. Needed for Secure cookies to be sent
// and for req.ip to reflect the real client address.
if (process.env.NODE_ENV === "production") {
  app.set("trust proxy", 1);
}

// Allow a comma-separated allowlist in CLIENT_URL so preview domains can talk to the API.
const allowedOrigins = CLIENT_URL.split(",").map((s) => s.trim()).filter(Boolean);
app.use(
  cors({
    origin(origin, cb) {
      if (!origin) return cb(null, true); // server-to-server, curl, webhooks
      if (allowedOrigins.includes(origin)) return cb(null, true);
      return cb(new Error(`Origin ${origin} not allowed by CORS`));
    },
    credentials: true,
  })
);

// The Dodo webhook needs the exact bytes we can HMAC — mount it BEFORE express.json().
app.post(
  "/api/billing/webhook",
  express.raw({ type: "application/json", limit: "1mb" }),
  handleDodoWebhook
);

app.use(express.json());
app.use(cookieParser());

const io = new Server(httpServer, {
  cors: {
    origin: allowedOrigins.length === 1 ? allowedOrigins[0] : allowedOrigins,
    methods: ["GET", "POST"],
    credentials: true,
  },
});

app.use("/api/auth", authRoutes);
app.use("/api/restaurant", restaurantRoutes);
app.use("/api/staff", staffRoutes);
app.use("/api/public", publicRoutes);
app.use("/api/guest", guestRoutes);
app.use("/api/payments", paymentRoutes);
app.use("/api/categories", categoryRoutes);
app.use("/api/menu-items", menuItemRoutes);
app.use("/api/tables", tableRoutes);
app.use("/api/manager", managerRoutes);
app.use("/api/kitchen", kitchenRouter);
app.use("/api/service", serviceRouter);
app.use("/api/sessions", sessionRouter);
app.use("/api/notifications", notificationRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/billing", billingRoutes);

app.get("/", (_req, res) => {
  res.json({
    message: "Welcome to SmartMenu API",
    status: "running",
  });
});

app.get("/api/health", (_req, res) => {
  res.json({
    success: true,
    message: "SmartMenu API is healthy",
    timestamp: new Date().toISOString(),
  });
});

app.get("/api/health/db", async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;

    res.json({
      success: true,
      message: "PostgreSQL connected successfully",
    });
  } catch (error) {
    console.error("Database health check failed:", error);

    res.status(503).json({
      success: false,
      message: "Database connection failed",
    });
  }
});

installSocketAuth(io);

httpServer.listen(PORT, async () => {
  console.log(`SmartMenu API running on port ${PORT}`);
  try {
    const { created } = await ensurePlatformAdmin();
    if (created) {
      console.log(
        `Platform admin bootstrapped. Default login: admin@keza-menu.com (change via PLATFORM_ADMIN_PASSWORD env).`,
      );
    }
  } catch (err) {
    console.error("Platform admin bootstrap failed:", err);
  }
});
