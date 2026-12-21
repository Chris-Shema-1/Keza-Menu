import { Router } from "express";

import { authenticate, authorize } from "../../middleware/auth.middleware.js";
import { createStaff, getStaff } from "./staff.controller.js";

const router = Router();

router.use(authenticate, authorize("MANAGER"));

router.get("/", getStaff);
router.post("/", createStaff);

export default router;
