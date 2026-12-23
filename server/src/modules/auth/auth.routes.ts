import { Router } from "express";
import { rateLimit } from "express-rate-limit";

import {
  changePassword,
  login,
  logout,
  logoutAll,
  refresh,
  register,
} from "./auth.controller.js";
import { authenticate } from "../../middleware/auth.middleware.js";
import { prisma } from "../../config/prisma.js";

const router = Router();

const loginLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 30,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { message: "Too many authentication attempts. Try again shortly." },
});

const registerLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { message: "Too many registration attempts. Try again later." },
});

router.post("/register", registerLimiter, register);
router.post("/login", loginLimiter, login);
router.post("/refresh", refresh);
router.post("/logout", authenticate, logout);
router.post("/logout-all", authenticate, logoutAll);
router.patch("/change-password", authenticate, changePassword);

router.get("/me", authenticate, async (req, res) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.auth!.userId },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        restaurantId: true,
        isActive: true,
      },
    });

    if (!user) {
      return res.status(404).json({ message: "User not found." });
    }

    return res.status(200).json({
      message: "Authenticated successfully.",
      user,
    });
  } catch (error) {
    console.error("/api/auth/me error:", error);
    return res.status(500).json({ message: "Unable to retrieve user." });
  }
});

export default router;
