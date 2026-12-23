import { Router } from "express";

import { authenticate, authorize } from "../../middleware/auth.middleware.js";
import {
  createMenuItem,
  deleteMenuItem,
  getMenuItem,
  listMenuItems,
  updateMenuItem,
} from "./menuItem.controller.js";

const router = Router();

router.use(authenticate, authorize("MANAGER"));

router.get("/", listMenuItems);
router.post("/", createMenuItem);
router.get("/:id", getMenuItem);
router.patch("/:id", updateMenuItem);
router.delete("/:id", deleteMenuItem);

export default router;
