import { Router } from "express";

import { authenticate, authorize } from "../../middleware/auth.middleware.js";
import { requireActiveSubscriptionForWrites } from "../../middleware/subscription.middleware.js";
import {
  createCategory,
  deleteCategory,
  getCategory,
  listCategories,
  updateCategory,
} from "./category.controller.js";

const router = Router();

router.use(authenticate, authorize("MANAGER"), requireActiveSubscriptionForWrites);

router.get("/", listCategories);
router.post("/", createCategory);
router.get("/:id", getCategory);
router.patch("/:id", updateCategory);
router.delete("/:id", deleteCategory);

export default router;
