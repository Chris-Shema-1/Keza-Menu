import { Router } from "express";
import { authenticate, authorize } from "../../middleware/auth.middleware.js";
import { getBillingStatus, startCheckout } from "./billing.controller.js";

const router = Router();

router.use(authenticate, authorize("MANAGER"));

router.get("/status", getBillingStatus);
router.post("/checkout", startCheckout);

export default router;
