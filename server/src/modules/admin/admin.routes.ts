import { Router } from "express";
import { rateLimit } from "express-rate-limit";

import { requireSuperAdmin } from "../../middleware/admin.middleware.js";
import {
  adminLogin,
  adminLogout,
  adminMe,
  adminRefresh,
  createRestaurant,
  getRestaurant,
  listRestaurants,
  setRestaurantStatus,
  updateRestaurant,
} from "./admin.controller.js";

const router = Router();

const adminLoginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { message: "Too many login attempts. Try again shortly." },
});

// Public (rate-limited) auth entry points.
router.post("/login", adminLoginLimiter, adminLogin);
router.post("/refresh", adminRefresh);

// Everything below requires a valid SUPER_ADMIN token.
router.use(requireSuperAdmin);

router.get("/me", adminMe);
router.post("/logout", adminLogout);

router.get("/restaurants", listRestaurants);
router.post("/restaurants", createRestaurant);
router.get("/restaurants/:id", getRestaurant);
router.patch("/restaurants/:id", updateRestaurant);
router.patch("/restaurants/:id/status", setRestaurantStatus);

export default router;
