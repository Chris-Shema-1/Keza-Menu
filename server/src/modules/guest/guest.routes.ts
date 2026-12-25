import { Router } from "express";
import { rateLimit } from "express-rate-limit";

import { authenticateGuest } from "../../middleware/guest.middleware.js";
import {
  cancelGuestOrder,
  createGuestOrder,
  createPaymentRequest,
  getGuestMenu,
  getGuestOrders,
  getGuestReceipt,
  getGuestSession,
} from "./guest.controller.js";

const router = Router();

const guestLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 60,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { message: "Too many requests. Try again shortly." },
});

router.use(guestLimiter);
router.use(authenticateGuest);

router.get("/session", getGuestSession);
router.get("/menu", getGuestMenu);
router.get("/receipt", getGuestReceipt);
router.get("/orders", getGuestOrders);
router.post("/orders", createGuestOrder);
router.delete("/orders/:id", cancelGuestOrder);
router.post("/payment-requests", createPaymentRequest);

export default router;
