import { Router } from "express";

import { authenticate, authorize } from "../../middleware/auth.middleware.js";
import { requireActiveSubscription } from "../../middleware/subscription.middleware.js";
import {
  getMyRestaurant,
  updateMyRestaurant,
} from "./restaurant.controller.js";

const router = Router();

router.get("/me", authenticate, getMyRestaurant);

router.patch(
  "/me",
  authenticate,
  authorize("MANAGER"),
  requireActiveSubscription,
  updateMyRestaurant
);

export default router;
