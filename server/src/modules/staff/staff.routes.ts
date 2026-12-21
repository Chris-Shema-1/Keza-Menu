import { Router } from "express";

import { authenticate, authorize } from "../../middleware/auth.middleware.js";
import {
  createStaff,
  getStaff,
  updateStaffRole,
  updateStaffStatus,
} from "./staff.controller.js";

const router = Router();

router.use(authenticate, authorize("MANAGER"));

router.get("/", getStaff);
router.post("/", createStaff);
router.patch("/:id/status", updateStaffStatus);
router.patch("/:id/role", updateStaffRole);

export default router;
