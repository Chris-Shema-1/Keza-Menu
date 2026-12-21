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

router.get("/me", authenticate, (req, res) => {
  return res.status(200).json({
    message: "Authenticated successfully.",
    user: req.auth,
  });
});

export default router;
