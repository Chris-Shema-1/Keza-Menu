import { Router } from "express";

import { authenticate, authorize } from "../../middleware/auth.middleware.js";
import {
  acknowledgePaymentRequest,
  confirmPayment,
  getPaymentRequest,
  listPaymentRequests,
} from "./payment.controller.js";

const router = Router();

router.use(authenticate, authorize("WAITER", "MANAGER"));

router.get("/requests", listPaymentRequests);
router.get("/requests/:id", getPaymentRequest);
router.patch("/requests/:id/acknowledge", acknowledgePaymentRequest);
router.post("/requests/:id/confirm", confirmPayment);

export default router;
