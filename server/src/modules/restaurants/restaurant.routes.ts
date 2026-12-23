import { Router } from "express";

import { authenticate, authorize } from "../../middleware/auth.middleware.js";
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
  updateMyRestaurant
);

export default router;
